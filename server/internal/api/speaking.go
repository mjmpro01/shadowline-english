package api

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"net/http"
	"strings"
	"time"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/storage"
	"github.com/shadowline/server/internal/store"
	"github.com/shadowline/server/internal/tutor"
)

// maxSpeakings is how many spoken answers the history shows.
const maxSpeakings = 50

// handleSpeaking is the tasks to answer out loud and the learner's answers so
// far.
func (s *Server) handleSpeaking(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	list, err := s.Store.Speakings(r.Context(), u.ID, maxSpeakings)
	if err != nil {
		s.failErr(w, err, "list spoken answers")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"tasks": tutor.SpeakingTasks, "speakings": list})
}

// handleCreateSpeaking keeps a recording of an answer and returns at once: the
// scoring worker listens to it, and the app asks for it again until it has
// been heard. The recording is the raw body, as a take's is.
func (s *Server) handleCreateSpeaking(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	task, ok := tutor.SpeakingTaskByID(r.URL.Query().Get("task"))
	if !ok {
		failCode(w, http.StatusBadRequest, "speaking.task", "there is no such task")
		return
	}
	if task.Kind != tutor.SpeakingRead && s.Tutor == nil {
		failCode(w, http.StatusServiceUnavailable, "tutor.unavailable", "the tutor is not set up on this server")
		return
	}
	// Each one is seconds of the scoring worker's CPU, which learners waiting
	// on a take's score share.
	if !s.limits.speakings.allow(u.ID.String()) {
		tooMany(w, "limit.speaking", "that is a lot of recordings — try again in a while")
		return
	}
	key, err := s.putAudio(r, storage.Takes, "speaking/"+u.ID.String(), isRecording)
	if err != nil {
		s.failErr(w, err, "store a spoken answer")
		return
	}
	saved, err := s.Store.CreateSpeaking(r.Context(), u.ID, store.NewSpeaking{
		Task: task.ID, Kind: task.Kind, Title: task.Title, Prompt: task.Prompt(), Line: task.Text, AudioKey: key,
	})
	if err != nil {
		s.dropSpeakingAudio(r.Context(), key)
		s.failErr(w, err, "keep a spoken answer")
		return
	}
	writeJSON(w, http.StatusCreated, saved)
}

// dropSpeakingAudio deletes a recording no row points at any more.
func (s *Server) dropSpeakingAudio(ctx context.Context, key string) {
	if err := s.Storage.Delete(context.WithoutCancel(ctx), storage.Takes, key); err != nil {
		s.Log.Warn("orphaned speaking audio", "key", key, "error", err)
	}
}

// heardWords is what the worker made of a text read aloud: see as_json in
// scoring/shadowline/words.py.
type heardWords struct {
	Accuracy float64  `json:"accuracy"`
	Missed   []string `json:"missed"`
}

// handleMarkSpeaking marks an answer the worker has heard: a text read aloud
// by how many of its words were heard, the others by the tutor. When the tutor
// fails the answer stays heard, to be marked again without recording it again.
func (s *Server) handleMarkSpeaking(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	var body struct {
		Locale string `json:"locale"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if body.Locale != "" && !languageTag.MatchString(body.Locale) {
		fail(w, http.StatusBadRequest, "locale is not a language tag")
		return
	}
	answer, err := s.Store.StartMarking(r.Context(), u.ID, id, time.Now())
	if errors.Is(err, store.ErrSpeakingBusy) {
		failCode(w, http.StatusConflict, "speaking.busy", err.Error())
		return
	}
	if err != nil {
		s.failErr(w, err, "mark a spoken answer")
		return
	}
	marked := false
	defer func() {
		if marked {
			return
		}
		if err := s.Store.StopMarking(context.WithoutCancel(r.Context()), id); err != nil {
			s.Log.Warn("cannot let go of a spoken answer", "id", id, "error", err)
		}
	}()

	var score int
	var feedback any
	var review []store.NewMistake
	if answer.Kind == tutor.SpeakingRead {
		var words heardWords
		if err := json.Unmarshal(answer.Words, &words); err != nil {
			s.failErr(w, err, "read what was heard")
			return
		}
		score = int(math.Round(min(1, max(0, words.Accuracy)) * 100))
		review = missedLines(answer.Line, words)
	} else {
		grade, ok := s.gradeSpeaking(w, r, answer, body.Locale)
		if !ok {
			return
		}
		score, feedback = grade.Scores.Score(), grade
		review = correctedLines(grade, store.FromSpeaking)
	}

	saved, first, err := s.Store.FinishMarking(r.Context(), u.ID, id, score, feedback, review, time.Now())
	if err != nil {
		s.failErr(w, err, "keep a spoken answer's marks")
		return
	}
	marked = true
	if first {
		s.logActivity(r.Context(), u.ID, store.ActSpeaking)
	}
	writeJSON(w, http.StatusOK, saved)
}

// gradeSpeaking has the tutor mark what was heard. It has answered the request
// itself when it returns false.
func (s *Server) gradeSpeaking(w http.ResponseWriter, r *http.Request, answer store.Speaking, locale string) (tutor.Grade, bool) {
	if s.Tutor == nil {
		failCode(w, http.StatusServiceUnavailable, "tutor.unavailable", "the tutor is not set up on this server")
		return tutor.Grade{}, false
	}
	task, ok := tutor.SpeakingTaskByID(answer.Task)
	if !ok {
		failCode(w, http.StatusBadRequest, "speaking.task", "there is no such task")
		return tutor.Grade{}, false
	}
	u, _ := auth.UserFrom(r.Context())
	marks, ok := s.askTutorOnce(w, r, u.ID,
		tutor.SpeakingGradeMessages(task, answer.Transcript, answer.Seconds, locale), tutor.GradeBudget)
	if !ok {
		return tutor.Grade{}, false
	}
	grade, err := tutor.ParseGrade(marks)
	if err != nil {
		s.Log.Warn("tutor marked a spoken answer in some other shape", "error", err)
		failCode(w, http.StatusBadGateway, "tutor.badFeedback", "the tutor's marks came back garbled — try again")
		return tutor.Grade{}, false
	}
	return grade, true
}

// missedLines is the words not heard, to come back in the review.
func missedLines(text string, words heardWords) []store.NewMistake {
	var out []store.NewMistake
	for _, word := range words.Missed {
		out = append(out, store.NewMistake{
			Kind: store.MistakeSay, Item: word, Source: store.FromSpeaking,
			Detail: store.MistakeDetail{Example: sentenceWith(text, word)},
		})
	}
	return out
}

// sentenceWith is the sentence of a text that has a word in it, for the review
// to show it in, or nothing when none has it.
func sentenceWith(text, word string) string {
	for _, sentence := range strings.SplitAfter(text, ". ") {
		for _, w := range strings.Fields(sentence) {
			if strings.EqualFold(strings.Trim(w, ".,?!;:"), word) {
				return strings.TrimSpace(sentence)
			}
		}
	}
	return ""
}

func (s *Server) handleGetSpeaking(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	found, err := s.Store.Speaking(r.Context(), u.ID, id)
	if err != nil {
		s.failErr(w, err, "spoken answer")
		return
	}
	writeJSON(w, http.StatusOK, found)
}

func (s *Server) handleSpeakingAudio(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	found, err := s.Store.Speaking(r.Context(), u.ID, id)
	if err != nil {
		s.failErr(w, err, "spoken answer")
		return
	}
	url, err := s.Storage.SignedGetURL(r.Context(), storage.Takes, found.AudioKey, audioURLTTL)
	if err != nil {
		s.failErr(w, err, "sign a spoken answer's url")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"url": url})
}

func (s *Server) handleDeleteSpeaking(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	key, err := s.Store.DeleteSpeaking(r.Context(), u.ID, id)
	if err != nil {
		s.failErr(w, err, "delete a spoken answer")
		return
	}
	s.dropSpeakingAudio(r.Context(), key)
	w.WriteHeader(http.StatusNoContent)
}

package api

import (
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/store"
	"github.com/shadowline/server/internal/tutor"
)

const (
	// maxWritingChars caps a text sent to be marked: a long opinion essay fits
	// in far less.
	maxWritingChars = 4000
	// minWritingWords is the least worth marking at all.
	minWritingWords = 20
	// maxWritings is how many the history shows.
	maxWritings = 50
	// maxWritingTopic caps a topic of the learner's own.
	maxWritingTopic = 120
)

// A corrected sentence comes back in the review to put back in order, which
// asks for a sentence of a few words, not one of a paragraph's.
const (
	minLineWords = 3
	maxLineWords = 20
)

// handleWriting is the tasks to write to and the learner's writings so far.
func (s *Server) handleWriting(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	list, err := s.Store.Writings(r.Context(), u.ID, maxWritings)
	if err != nil {
		s.failErr(w, err, "list writings")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"tasks": tutor.WritingTasks, "writings": list})
}

// handleMarkWriting has the tutor mark a text written for a task, and keeps
// it. Nothing is kept when the tutor fails or its marks come back garbled: the
// learner still has the text in the box to send again.
func (s *Server) handleMarkWriting(w http.ResponseWriter, r *http.Request) {
	if s.Tutor == nil {
		failCode(w, http.StatusServiceUnavailable, "tutor.unavailable", "the tutor is not set up on this server")
		return
	}
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Task   string `json:"task"`
		Topic  string `json:"topic"`
		Text   string `json:"text"`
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
	topic := strings.TrimSpace(body.Topic)
	if body.Task == tutor.FreeTask && (topic == "" || len([]rune(topic)) > maxWritingTopic) {
		failCode(w, http.StatusBadRequest, "writing.topic", "say in a few words what you are writing about")
		return
	}
	task, ok := tutor.WritingTaskByID(body.Task, topic)
	if !ok {
		failCode(w, http.StatusBadRequest, "writing.task", "there is no such task")
		return
	}
	text := strings.TrimSpace(body.Text)
	if len([]rune(text)) > maxWritingChars {
		failCode(w, http.StatusBadRequest, "writing.tooLong", fmt.Sprintf("a writing can be at most %d characters", maxWritingChars))
		return
	}
	words := len(strings.Fields(text))
	if words < minWritingWords {
		failCode(w, http.StatusBadRequest, "writing.tooShort", fmt.Sprintf("write at least %d words to be marked", minWritingWords))
		return
	}

	answer, ok := s.askTutorOnce(w, r, u.ID, tutor.GradeMessages(task, text, body.Locale), tutor.GradeBudget)
	if !ok {
		return
	}
	grade, err := tutor.ParseGrade(answer)
	if err != nil {
		s.Log.Warn("tutor marked a writing in some other shape", "error", err)
		failCode(w, http.StatusBadGateway, "tutor.badFeedback", "the tutor's marks came back garbled — try again")
		return
	}

	saved, first, err := s.Store.SaveWriting(r.Context(), u.ID, store.NewWriting{
		Task: task.ID, Kind: task.Kind, Title: task.Title, Prompt: taskText(task), Body: text,
		Words: words, Score: grade.Scores.Score(), Feedback: grade, Corrected: correctedLines(grade, store.FromWriting),
	}, time.Now())
	if err != nil {
		s.failErr(w, err, "keep a writing")
		return
	}
	if first {
		s.logActivity(r.Context(), u.ID, store.ActWriting)
	}
	writeJSON(w, http.StatusCreated, saved)
}

// correctedLines is the tutor's corrections worth putting back in order in the
// review.
func correctedLines(grade tutor.Grade, source string) []store.NewMistake {
	var out []store.NewMistake
	for _, c := range grade.Corrections {
		if n := len(strings.Fields(c.Corrected)); n < minLineWords || n > maxLineWords {
			continue
		}
		out = append(out, store.NewMistake{
			Kind: store.MistakeLine, Item: c.Corrected, Source: source,
			Detail: store.MistakeDetail{Vi: c.Vi, Explain: c.Why},
		})
	}
	return out
}

// taskText is the task as it was set, the email to answer included.
func taskText(t tutor.WritingTask) string {
	if t.Email == "" {
		return t.Prompt
	}
	return t.Email + "\n\n" + t.Prompt
}

func (s *Server) handleGetWriting(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	found, err := s.Store.Writing(r.Context(), u.ID, id)
	if err != nil {
		s.failErr(w, err, "writing")
		return
	}
	writeJSON(w, http.StatusOK, found)
}

func (s *Server) handleDeleteWriting(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	if err := s.Store.DeleteWriting(r.Context(), u.ID, id); err != nil {
		s.failErr(w, err, "delete a writing")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

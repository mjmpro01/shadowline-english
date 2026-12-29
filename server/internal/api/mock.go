package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/storage"
	"github.com/shadowline/server/internal/store"
	"github.com/shadowline/server/internal/tutor"
)

const (
	// maxMocks is how many mock tests the history shows.
	maxMocks = 50
	// maxMockLines is how many corrected sentences one mock test puts in the
	// review: a whole paper's would bury everything else there.
	maxMockLines = 6
)

// mockView is a mock test with the paper it was sat on, nil when the paper is
// no longer offered.
type mockView struct {
	store.Mock
	Test *tutor.MockPaper `json:"test"`
}

func viewMock(m store.Mock) mockView {
	out := mockView{Mock: m}
	if p, ok := tutor.MockPaperByID(m.Paper); ok {
		out.Test = &p
	}
	return out
}

// handleMocks is the papers to sit and the learner's mock tests so far.
func (s *Server) handleMocks(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	list, err := s.Store.Mocks(r.Context(), u.ID, maxMocks)
	if err != nil {
		s.failErr(w, err, "list mock tests")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"papers": tutor.MockPapers, "mocks": list})
}

// handleCreateMock starts a speaking test, or keeps a writing test whole. It
// does not mark: handleMarkMock does, so that a tutor that fails costs the
// learner a click rather than an hour's writing.
func (s *Server) handleCreateMock(w http.ResponseWriter, r *http.Request) {
	if s.Tutor == nil {
		failCode(w, http.StatusServiceUnavailable, "tutor.unavailable", "the tutor is not set up on this server")
		return
	}
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Paper string         `json:"paper"`
		Texts map[int]string `json:"texts"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	paper, ok := tutor.MockPaperByID(body.Paper)
	if !ok {
		failCode(w, http.StatusBadRequest, "mock.paper", "there is no such test")
		return
	}
	texts := map[int]string{}
	if paper.Skill == tutor.MockWriting {
		for number, text := range body.Texts {
			if _, ok := paper.Item(number); !ok {
				fail(w, http.StatusBadRequest, "there is no such question")
				return
			}
			if text = strings.TrimSpace(text); text == "" {
				continue
			}
			if len([]rune(text)) > maxWritingChars {
				failCode(w, http.StatusBadRequest, "writing.tooLong", fmt.Sprintf("a writing can be at most %d characters", maxWritingChars))
				return
			}
			texts[number] = text
		}
		if len(texts) == 0 {
			failCode(w, http.StatusBadRequest, "mock.empty", "there is no answer to mark")
			return
		}
	}
	saved, err := s.Store.CreateMock(r.Context(), u.ID, paper.ID, paper.Skill, texts)
	if err != nil {
		s.failErr(w, err, "keep a mock test")
		return
	}
	writeJSON(w, http.StatusCreated, viewMock(saved))
}

// handleAnswerMock keeps the recording of one question of a speaking test.
func (s *Server) handleAnswerMock(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	mock, err := s.Store.Mock(r.Context(), u.ID, id)
	if err != nil {
		s.failErr(w, err, "mock test")
		return
	}
	paper, _ := tutor.MockPaperByID(mock.Paper)
	number, _ := strconv.Atoi(r.URL.Query().Get("number"))
	item, ok := paper.Item(number)
	if !ok || item.Speaking == nil {
		fail(w, http.StatusBadRequest, "there is no such question")
		return
	}
	if !s.limits.speakings.allow(u.ID.String()) {
		tooMany(w, "limit.speaking", "that is a lot of recordings — try again in a while")
		return
	}
	key, err := s.putAudio(r, storage.Takes, "speaking/"+u.ID.String(), isRecording)
	if err != nil {
		s.failErr(w, err, "store a mock answer")
		return
	}
	task := *item.Speaking
	kept, err := s.Store.AnswerMock(r.Context(), u.ID, id, number, store.NewSpeaking{
		Task: task.ID, Kind: task.Kind, Title: task.Title, Prompt: task.Prompt(), Line: task.Text, AudioKey: key,
	})
	if !kept {
		s.dropSpeakingAudio(r.Context(), key)
	}
	if errors.Is(err, store.ErrMockBusy) {
		failCode(w, http.StatusConflict, "mock.busy", err.Error())
		return
	}
	if err != nil {
		s.failErr(w, err, "keep a mock answer")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// handleMarkMock marks a mock test: texts read aloud by the words heard, and
// everything else by the tutor in one question. When the tutor fails the test
// stays as it was, to be marked again.
func (s *Server) handleMarkMock(w http.ResponseWriter, r *http.Request) {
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
	mock, err := s.Store.StartMockMarking(r.Context(), u.ID, id, time.Now())
	if errors.Is(err, store.ErrMockBusy) {
		failCode(w, http.StatusConflict, "mock.busy", err.Error())
		return
	}
	if err != nil {
		s.failErr(w, err, "mark a mock test")
		return
	}
	marked := false
	defer func() {
		if marked {
			return
		}
		if err := s.Store.StopMockMarking(context.WithoutCancel(r.Context()), id); err != nil {
			s.Log.Warn("cannot let go of a mock test", "id", id, "error", err)
		}
	}()

	paper, ok := tutor.MockPaperByID(mock.Paper)
	if !ok {
		failCode(w, http.StatusBadRequest, "mock.paper", "there is no such test")
		return
	}
	if len(mock.Texts) == 0 && len(mock.Answers) == 0 {
		failCode(w, http.StatusBadRequest, "mock.empty", "there is no answer to mark")
		return
	}
	report, review, ok := s.gradeMock(w, r, u.ID, paper, mock, body.Locale)
	if !ok {
		return
	}
	saved, first, err := s.Store.FinishMock(r.Context(), u.ID, id, report.Score(paper.Skill), report, review, time.Now())
	if err != nil {
		s.failErr(w, err, "keep a mock test's marks")
		return
	}
	marked = true
	if first {
		s.logActivity(r.Context(), u.ID, store.ActMock)
	}
	writeJSON(w, http.StatusOK, viewMock(saved))
}

// gradeMock is the marks on every question of a paper, in order, and what
// comes back in the review. It has answered the request itself when it returns
// false.
func (s *Server) gradeMock(w http.ResponseWriter, r *http.Request, user uuid.UUID, paper tutor.MockPaper, mock store.Mock, locale string) (tutor.MockReport, []store.NewMistake, bool) {
	spoken := map[int]store.MockAnswer{}
	for _, a := range mock.Answers {
		spoken[a.Number] = a
	}
	marks := map[int]tutor.MockMark{}
	var toTutor []tutor.MockAnswer
	var review []store.NewMistake
	for _, item := range paper.Items {
		mark := tutor.MockMark{Number: item.Number, Max: item.Max, Kind: item.Kind(), Corrections: []tutor.Correction{}}
		answer, said := spoken[item.Number]
		text := mock.Texts[item.Number]
		switch {
		case item.Writing != nil && text != "":
			toTutor = append(toTutor, tutor.MockAnswer{Item: item, Text: text})
			continue
		case !said:
			mark.Missing = "blank"
		case answer.Status == store.SpeakingFailed && answer.Error == "silent":
			mark.Missing = "silent"
		case answer.Status == store.SpeakingFailed:
			mark.Missing = "failed"
		case item.Kind() == tutor.SpeakingRead:
			var words heardWords
			if err := json.Unmarshal(answer.Words, &words); err != nil {
				s.failErr(w, err, "read what was heard")
				return tutor.MockReport{}, nil, false
			}
			mark.Score = tutor.ReadAloudScore(words.Accuracy)
			review = append(review, missedLines(answer.Line, words)...)
		default:
			toTutor = append(toTutor, tutor.MockAnswer{Item: item, Text: answer.Transcript, Seconds: answer.Seconds})
			continue
		}
		marks[item.Number] = mark
	}

	// Nothing for the tutor: only texts read aloud, or silence.
	report := tutor.MockReport{Strengths: []string{}, Tips: []string{}}
	if len(toTutor) > 0 {
		if s.Tutor == nil {
			failCode(w, http.StatusServiceUnavailable, "tutor.unavailable", "the tutor is not set up on this server")
			return report, nil, false
		}
		answer, ok := s.askTutorOnce(w, r, user, tutor.MockMessages(paper.Skill, toTutor, locale), tutor.MockBudget)
		if !ok {
			return report, nil, false
		}
		var err error
		if report, err = tutor.ParseMock(answer, toTutor); err != nil {
			s.Log.Warn("tutor marked a mock test in some other shape", "error", err)
			failCode(w, http.StatusBadGateway, "tutor.badFeedback", "the tutor's marks came back garbled — try again")
			return report, nil, false
		}
	}
	source := store.FromSpeaking
	if paper.Skill == tutor.MockWriting {
		source = store.FromWriting
	}
	var lines []store.NewMistake
	for _, m := range report.Items {
		marks[m.Number] = m
		lines = append(lines, correctedLines(tutor.Grade{Corrections: m.Corrections}, source)...)
	}
	if len(lines) > maxMockLines {
		lines = lines[:maxMockLines]
	}
	report.Items = make([]tutor.MockMark, 0, len(paper.Items))
	for _, item := range paper.Items {
		report.Items = append(report.Items, marks[item.Number])
	}
	return report, append(review, lines...), true
}

func (s *Server) handleGetMock(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	found, err := s.Store.Mock(r.Context(), u.ID, id)
	if err != nil {
		s.failErr(w, err, "mock test")
		return
	}
	writeJSON(w, http.StatusOK, viewMock(found))
}

func (s *Server) handleDeleteMock(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	keys, err := s.Store.DeleteMock(r.Context(), u.ID, id)
	if err != nil {
		s.failErr(w, err, "delete a mock test")
		return
	}
	for _, key := range keys {
		s.dropSpeakingAudio(r.Context(), key)
	}
	w.WriteHeader(http.StatusNoContent)
}

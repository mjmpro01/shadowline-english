package api

import (
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/store"
)

// Luyện theo Part: the parts, a set drawn from one, and each item checked.

func (s *Server) handleToeicPracticeParts(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	parts, err := s.Store.ToeicPracticeParts(r.Context(), u.ID)
	if err != nil {
		s.failErr(w, err, "toeic practice parts")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"parts": parts})
}

func (s *Server) handleStartToeicPractice(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Part int    `json:"part"`
		Mode string `json:"mode"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if body.Mode == "" {
		body.Mode = store.PracticeNew
	}
	set, err := s.Store.StartToeicPractice(r.Context(), u.ID, body.Part, body.Mode, time.Now())
	switch {
	case errors.Is(err, store.ErrToeicPart), errors.Is(err, store.ErrPracticeMode):
		failCode(w, http.StatusBadRequest, "toeicPart.invalid", err.Error())
		return
	case errors.Is(err, store.ErrNothingToRedo):
		failCode(w, http.StatusConflict, "toeicPart.nothingToRedo", err.Error())
		return
	case err != nil:
		s.failErr(w, err, "start toeic practice")
		return
	}
	writeJSON(w, http.StatusCreated, set)
}

func practiceID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id <= 0 {
		fail(w, http.StatusNotFound, "no such set")
		return 0, false
	}
	return id, true
}

func (s *Server) handleToeicPractice(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	id, ok := practiceID(w, r)
	if !ok {
		return
	}
	set, err := s.Store.ToeicPracticeSession(r.Context(), u.ID, id)
	if errors.Is(err, store.ErrNotFound) {
		fail(w, http.StatusNotFound, "no such set")
		return
	}
	if err != nil {
		s.failErr(w, err, "toeic practice")
		return
	}
	writeJSON(w, http.StatusOK, set)
}

func (s *Server) handleCheckToeicPractice(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	id, ok := practiceID(w, r)
	if !ok {
		return
	}
	var body struct {
		Item    string         `json:"item"`
		Answers map[string]int `json:"answers"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	got, err := s.Store.CheckToeicPractice(r.Context(), u.ID, id, body.Item, body.Answers, time.Now())
	switch {
	case errors.Is(err, store.ErrNotFound):
		fail(w, http.StatusNotFound, "no such set")
		return
	case errors.Is(err, store.ErrNotInPractice), errors.Is(err, store.ErrUnknownAnswer):
		failCode(w, http.StatusBadRequest, "toeicPart.invalid", err.Error())
		return
	case errors.Is(err, store.ErrChecked):
		failCode(w, http.StatusConflict, "toeicPart.checked", err.Error())
		return
	case err != nil:
		s.failErr(w, err, "check toeic practice")
		return
	}
	if got.First {
		s.logActivity(r.Context(), u.ID, store.ActToeicPart)
	}
	writeJSON(w, http.StatusOK, got)
}

// handleTestToeicPracticeKey is a set's answers, for the browser tests.
// AUTH_FAKE=1 only.
func (s *Server) handleTestToeicPracticeKey(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	id, ok := practiceID(w, r)
	if !ok {
		return
	}
	key, err := s.Store.ToeicPracticeKey(r.Context(), u.ID, id)
	if errors.Is(err, store.ErrNotFound) {
		fail(w, http.StatusNotFound, "no such set")
		return
	}
	if err != nil {
		s.failErr(w, err, "toeic practice key")
		return
	}
	writeJSON(w, http.StatusOK, key)
}

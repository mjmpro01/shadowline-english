package api

import (
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/bank"
	"github.com/shadowline/server/internal/store"
)

// handleBankTests lists the question bank's tests, with how the learner has
// done on each.
func (s *Server) handleBankTests(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	tests, err := s.Store.BankTests(r.Context(), u.ID)
	if err != nil {
		s.failErr(w, err, "bank tests")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"tests": tests, "pass": bank.Pass})
}

// handleBankTest is one test to take, without its answers.
func (s *Server) handleBankTest(w http.ResponseWriter, r *http.Request) {
	t, err := s.Store.BankTestToTake(r.Context(), chi.URLParam(r, "id"))
	if errors.Is(err, store.ErrNotFound) {
		fail(w, http.StatusNotFound, "no such test")
		return
	}
	if err != nil {
		s.failErr(w, err, "bank test")
		return
	}
	writeJSON(w, http.StatusOK, t)
}

// handleFinishBankTest marks a test. The first one finished in a day counts
// toward the goal; finishing the same attempt again changes nothing.
func (s *Server) handleFinishBankTest(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		AttemptKey uuid.UUID              `json:"attemptKey"`
		StartedAt  *time.Time             `json:"startedAt"`
		Answers    map[string]int         `json:"answers"`
		Spoken     map[string]bank.Spoken `json:"spoken"`
		// half: a full TOEIC test's listening or reading taken alone.
		Half string `json:"half"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if body.AttemptKey == uuid.Nil || len(body.Answers) > 200 || len(body.Spoken) > 20 {
		failCode(w, http.StatusBadRequest, "test.badSheet", "an attempt key, and at most a test's worth of answers")
		return
	}
	now := time.Now()
	if body.StartedAt != nil && (body.StartedAt.After(now) || now.Sub(*body.StartedAt) > 24*time.Hour) {
		body.StartedAt = nil
	}
	result, err := s.Store.FinishBankTest(r.Context(), u.ID, chi.URLParam(r, "id"), body.AttemptKey, body.StartedAt,
		bank.Sheet{Answers: body.Answers, Spoken: body.Spoken, Half: body.Half}, now)
	switch {
	case errors.Is(err, store.ErrNotFound):
		fail(w, http.StatusNotFound, "no such test")
		return
	case errors.Is(err, store.ErrUnknownAnswer):
		failCode(w, http.StatusBadRequest, "test.badSheet", err.Error())
		return
	case errors.Is(err, store.ErrBadHalf):
		failCode(w, http.StatusBadRequest, "test.badHalf", err.Error())
		return
	case err != nil:
		s.failErr(w, err, "finish bank test")
		return
	}
	if result.First {
		s.logActivity(r.Context(), u.ID, store.ActBankTest)
	}
	writeJSON(w, http.StatusOK, result)
}

// handleBankAttempt is one of the learner's attempts, to look back over.
func (s *Server) handleBankAttempt(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		fail(w, http.StatusNotFound, "no such attempt")
		return
	}
	result, err := s.Store.BankAttempt(r.Context(), u.ID, id)
	if errors.Is(err, store.ErrNotFound) {
		fail(w, http.StatusNotFound, "no such attempt")
		return
	}
	if err != nil {
		s.failErr(w, err, "bank attempt")
		return
	}
	writeJSON(w, http.StatusOK, result)
}

// handleTestBankKey is a test's answers, for the browser tests. AUTH_FAKE=1 only.
func (s *Server) handleTestBankKey(w http.ResponseWriter, r *http.Request) {
	key, err := s.Store.BankAnswerKey(r.Context(), chi.URLParam(r, "id"))
	if errors.Is(err, store.ErrNotFound) {
		fail(w, http.StatusNotFound, "no such test")
		return
	}
	if err != nil {
		s.failErr(w, err, "bank key")
		return
	}
	writeJSON(w, http.StatusOK, key)
}

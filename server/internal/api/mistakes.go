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

// handleMistakeReview is the learner's review now: the mistakes that are due,
// words for wrong options, and counts.
func (s *Server) handleMistakeReview(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	review, err := s.Store.ReviewOf(r.Context(), u.ID, time.Now())
	if err != nil {
		s.failErr(w, err, "mistake review")
		return
	}
	writeJSON(w, http.StatusOK, review)
}

// handleFinishMistakeReview records a review's answers. The first review of
// the day counts toward the goal.
func (s *Server) handleFinishMistakeReview(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Results []store.ReviewAnswer `json:"results"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	done, err := s.Store.FinishReview(r.Context(), u.ID, body.Results, time.Now())
	if errors.Is(err, store.ErrNotYours) {
		failCode(w, http.StatusBadRequest, "review.notYours", err.Error())
		return
	}
	if err != nil {
		s.failErr(w, err, "finish mistake review")
		return
	}
	if done.First {
		s.logActivity(r.Context(), u.ID, store.ActMistakeReview)
	}
	writeJSON(w, http.StatusOK, done)
}

// handleMistakes lists the learner's mistakes: to learn first, then learned.
func (s *Server) handleMistakes(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	page, _ := strconv.Atoi(r.URL.Query().Get("page"))
	if page < 0 {
		page = 0
	}
	const size = 50
	list, err := s.Store.Mistakes(r.Context(), u.ID, size, page*size)
	if err != nil {
		s.failErr(w, err, "mistakes")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"items": list, "more": len(list) == size})
}

// handleDismissMistake marks a mistake learned without reviewing it.
func (s *Server) handleDismissMistake(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		fail(w, http.StatusNotFound, "no such mistake")
		return
	}
	if err := s.Store.DismissMistake(r.Context(), u.ID, id, time.Now()); err != nil {
		s.failErr(w, err, "dismiss mistake")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

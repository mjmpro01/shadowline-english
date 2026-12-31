package api

import (
	"errors"
	"net/http"
	"time"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/store"
)

// handleToeicProgress is the learner's TOEIC target, scores and weak spots.
func (s *Server) handleToeicProgress(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	progress, err := s.Store.ToeicProgress(r.Context(), u.ID, time.Now())
	if err != nil {
		s.failErr(w, err, "toeic progress")
		return
	}
	writeJSON(w, http.StatusOK, progress)
}

// handleSetToeicGoal replaces the target and answers with the progress.
func (s *Server) handleSetToeicGoal(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var goal store.ToeicGoal
	if err := decodeJSON(r, &goal); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	now := time.Now()
	switch err := s.Store.SetToeicGoal(r.Context(), u.ID, goal, now); {
	case errors.Is(err, store.ErrBadToeicGoal):
		failCode(w, http.StatusBadRequest, "toeic.goal", err.Error())
		return
	case err != nil:
		s.failErr(w, err, "set toeic goal")
		return
	}
	if err := s.Store.ReplanToeic(r.Context(), u.ID, s.Tutor != nil, now); err != nil {
		s.failErr(w, err, "toeic plan")
		return
	}
	s.handleToeicProgress(w, r)
}

// handleToeicPlan is what to do today for the TOEIC, and the days around it.
func (s *Server) handleToeicPlan(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	plan, err := s.Store.ToeicPlan(r.Context(), u.ID, s.Tutor != nil, time.Now())
	if err != nil {
		s.failErr(w, err, "toeic plan")
		return
	}
	writeJSON(w, http.StatusOK, plan)
}

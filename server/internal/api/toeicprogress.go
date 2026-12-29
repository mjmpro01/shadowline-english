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
	switch err := s.Store.SetToeicGoal(r.Context(), u.ID, goal, time.Now()); {
	case errors.Is(err, store.ErrBadToeicGoal):
		failCode(w, http.StatusBadRequest, "toeic.goal", err.Error())
		return
	case err != nil:
		s.failErr(w, err, "set toeic goal")
		return
	}
	s.handleToeicProgress(w, r)
}

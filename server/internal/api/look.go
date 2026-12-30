package api

import (
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/store"
)

// handleLookUnits is the lessons of Nhìn là hiểu, and those the learner has done.
func (s *Server) handleLookUnits(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	list, err := s.Store.LookUnits(r.Context(), u.ID, time.Now())
	if err != nil {
		s.failErr(w, err, "look")
		return
	}
	writeJSON(w, http.StatusOK, list)
}

// handleLookUnit is one lesson.
func (s *Server) handleLookUnit(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	unit, err := s.Store.LookUnit(r.Context(), u.ID, chi.URLParam(r, "id"))
	if err != nil {
		s.failErr(w, err, "look unit")
		return
	}
	writeJSON(w, http.StatusOK, unit)
}

// handleFinishLook keeps a lesson done to its end.
func (s *Server) handleFinishLook(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Slips  int      `json:"slips"`
		Missed []string `json:"missed"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	got, err := s.Store.FinishLook(r.Context(), u.ID, chi.URLParam(r, "id"), body.Slips, body.Missed, time.Now())
	switch {
	case errors.Is(err, store.ErrLookResult):
		fail(w, http.StatusBadRequest, err.Error())
		return
	case err != nil:
		s.failErr(w, err, "finish look")
		return
	}
	if got.Coins > 0 {
		s.logActivity(r.Context(), u.ID, store.ActGame)
	}
	writeJSON(w, http.StatusOK, got)
}

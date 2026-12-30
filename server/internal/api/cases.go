package api

import (
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/cases"
	"github.com/shadowline/server/internal/store"
)

// handleCases is the mysteries of Thám tử, and how the learner did at each.
func (s *Server) handleCases(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	list, err := s.Store.Cases(r.Context(), u.ID, time.Now())
	if err != nil {
		s.failErr(w, err, "cases")
		return
	}
	writeJSON(w, http.StatusOK, list)
}

// handleCase is one mystery, without its answer while it is open.
func (s *Server) handleCase(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	c, err := s.Store.Case(r.Context(), u.ID, chi.URLParam(r, "id"))
	if err != nil {
		s.failErr(w, err, "case")
		return
	}
	writeJSON(w, http.StatusOK, c)
}

// handleAccuse judges a suspect's line and the clue against it.
func (s *Server) handleAccuse(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		cases.Accusation
		Misses int `json:"misses"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	got, err := s.Store.Accuse(r.Context(), u.ID, chi.URLParam(r, "id"), body.Accusation, body.Misses, time.Now())
	switch {
	case errors.Is(err, store.ErrAccusation):
		fail(w, http.StatusBadRequest, err.Error())
		return
	case errors.Is(err, store.ErrCaseClosed), errors.Is(err, store.ErrCaseStale):
		fail(w, http.StatusConflict, err.Error())
		return
	case err != nil:
		s.failErr(w, err, "accuse")
		return
	}
	if got.Coins > 0 {
		s.logActivity(r.Context(), u.ID, store.ActGame)
	}
	writeJSON(w, http.StatusOK, got)
}

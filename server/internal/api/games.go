package api

import (
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/store"
)

// handleGames is the learner's records in the games.
func (s *Server) handleGames(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	state, err := s.Store.GamesState(r.Context(), u.ID, time.Now())
	if err != nil {
		s.failErr(w, err, "games")
		return
	}
	writeJSON(w, http.StatusOK, state)
}

// handleGameRound is the words of a new round: ?level=, A1 to B2.
func (s *Server) handleGameRound(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	words, err := s.Store.GameRound(r.Context(), u.ID, chi.URLParam(r, "game"), r.URL.Query().Get("level"))
	if errors.Is(err, store.ErrNoGame) {
		fail(w, http.StatusNotFound, err.Error())
		return
	}
	if err != nil {
		s.failErr(w, err, "game round")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"words": words})
}

// handleFinishGame scores a play and keeps it.
func (s *Server) handleFinishGame(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var play store.GamePlay
	if err := decodeJSON(r, &play); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	result, err := s.Store.FinishGame(r.Context(), u.ID, chi.URLParam(r, "game"), play, time.Now())
	switch {
	case errors.Is(err, store.ErrNoGame):
		fail(w, http.StatusNotFound, err.Error())
		return
	case errors.Is(err, store.ErrGameSheet):
		fail(w, http.StatusBadRequest, err.Error())
		return
	case err != nil:
		s.failErr(w, err, "finish game")
		return
	}
	if result.Coins > 0 {
		s.logActivity(r.Context(), u.ID, store.ActGame)
	}
	writeJSON(w, http.StatusOK, result)
}

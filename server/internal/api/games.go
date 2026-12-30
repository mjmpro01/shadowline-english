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

// handleGameBoard is the week's board of the games.
func (s *Server) handleGameBoard(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	board, err := s.Store.GameBoard(r.Context(), u.ID, leaderboardSize, time.Now())
	if err != nil {
		s.failErr(w, err, "game board")
		return
	}
	writeJSON(w, http.StatusOK, board)
}

// handleGameRound is the words of a new round: ?level=, A1 to B2.
func (s *Server) handleGameRound(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	round, err := s.Store.GameRound(r.Context(), u.ID, chi.URLParam(r, "game"), r.URL.Query().Get("level"), time.Now())
	if errors.Is(err, store.ErrNoGame) {
		fail(w, http.StatusNotFound, err.Error())
		return
	}
	if err != nil {
		s.failErr(w, err, "game round")
		return
	}
	writeJSON(w, http.StatusOK, round)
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

// handleGameQuests is the day's quests in the games.
func (s *Server) handleGameQuests(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	quests, err := s.Store.GameQuestsOf(r.Context(), u.ID, time.Now())
	if err != nil {
		s.failErr(w, err, "game quests")
		return
	}
	writeJSON(w, http.StatusOK, quests)
}

// handleClaimGameQuest takes the coins of one that is done, or of the chest.
func (s *Server) handleClaimGameQuest(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Quest string `json:"quest"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	quests, err := s.Store.ClaimGameQuest(r.Context(), u.ID, body.Quest, time.Now())
	if err != nil {
		s.arenaRefusal(w, err, "claim game quest")
		return
	}
	writeJSON(w, http.StatusOK, quests)
}

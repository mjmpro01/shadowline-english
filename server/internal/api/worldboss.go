package api

import (
	"net/http"
	"time"

	"github.com/shadowline/server/internal/auth"
)

// The week's boss, which every learner takes on together.

func (s *Server) handleWorldBoss(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	boss, err := s.Store.WorldBossOf(r.Context(), u.ID, time.Now())
	if err != nil {
		s.failErr(w, err, "world boss")
		return
	}
	writeJSON(w, http.StatusOK, boss)
}

func (s *Server) handleStartBossDuel(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	duel, err := s.Store.StartBossDuel(r.Context(), u.ID, time.Now())
	if err != nil {
		s.duelRefusal(w, err, "start boss duel")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"duel": duel})
}

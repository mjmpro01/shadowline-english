package api

import (
	"net/http"
	"time"

	"github.com/shadowline/server/internal/auth"
)

// The Arena's day: quests, their chest, and the check-in.

func (s *Server) handleArenaDaily(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	day, err := s.Store.DailyArenaOf(r.Context(), u.ID, time.Now())
	if err != nil {
		s.failErr(w, err, "arena daily")
		return
	}
	writeJSON(w, http.StatusOK, day)
}

func (s *Server) handleClaimQuest(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Quest string `json:"quest"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	day, err := s.Store.ClaimQuest(r.Context(), u.ID, body.Quest, time.Now())
	if err != nil {
		s.arenaRefusal(w, err, "claim quest")
		return
	}
	writeJSON(w, http.StatusOK, day)
}

func (s *Server) handleCheckin(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	reward, day, err := s.Store.ClaimCheckin(r.Context(), u.ID, time.Now())
	if err != nil {
		s.arenaRefusal(w, err, "check in")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"reward": reward, "daily": day})
}

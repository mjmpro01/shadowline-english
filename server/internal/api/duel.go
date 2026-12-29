package api

import (
	"errors"
	"net/http"
	"time"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/store"
)

// Word duels against the tower.

func (s *Server) duelRefusal(w http.ResponseWriter, err error, action string) {
	refusals := []struct {
		err  error
		code string
	}{
		{store.ErrFloorLocked, "duel.locked"},
		{store.ErrNoEnergy, "duel.noEnergy"},
		{store.ErrDuelOver, "duel.over"},
		{store.ErrDuelStale, "duel.stale"},
		{store.ErrBossTired, "boss.tired"},
		{store.ErrBossDefeated, "boss.defeated"},
		{store.ErrNoFighter, "arena.noFighter"},
	}
	for _, r := range refusals {
		if errors.Is(err, r.err) {
			failCode(w, http.StatusConflict, r.code, r.err.Error())
			return
		}
	}
	s.arenaRefusal(w, err, action)
}

func (s *Server) handleTower(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	tower, err := s.Store.TowerOf(r.Context(), u.ID, time.Now())
	if err != nil {
		s.duelRefusal(w, err, "tower")
		return
	}
	writeJSON(w, http.StatusOK, tower)
}

func (s *Server) handleDuel(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	duel, err := s.Store.ActiveDuel(r.Context(), u.ID)
	if err != nil {
		s.failErr(w, err, "duel")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"duel": duel})
}

func (s *Server) handleDuelStart(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Floor int  `json:"floor"`
		Voice bool `json:"voice"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	duel, err := s.Store.StartDuel(r.Context(), u.ID, body.Floor, body.Voice, time.Now())
	if err != nil {
		s.duelRefusal(w, err, "start duel")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"duel": duel})
}

func (s *Server) handleDuelAnswer(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		ID       int64  `json:"id"`
		Turn     int    `json:"turn"`
		Answer   string `json:"answer"`
		Special  bool   `json:"special"`
		Ultimate bool   `json:"ultimate"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	turn, duel, err := s.Store.AnswerDuel(r.Context(), u.ID, body.ID, body.Turn, body.Answer, body.Special, body.Ultimate, time.Now())
	if err != nil {
		s.duelRefusal(w, err, "answer duel")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"turn": turn, "duel": duel})
}

// handleDuelQuiet goes on with a voice duel by choosing answers.
func (s *Server) handleDuelQuiet(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	duel, err := s.Store.QuietDuel(r.Context(), u.ID, time.Now())
	if err != nil {
		s.duelRefusal(w, err, "quiet duel")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"duel": duel})
}

func (s *Server) handleDuelFlee(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	if err := s.Store.FleeDuel(r.Context(), u.ID); err != nil {
		s.duelRefusal(w, err, "flee duel")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// handleTestDuelAnswer is the answer to the question being asked, for a
// browser test that has to win. AUTH_FAKE=1 only.
func (s *Server) handleTestDuelAnswer(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	answer, err := s.Store.DuelAnswerKey(r.Context(), u.ID)
	if err != nil {
		s.failErr(w, err, "test duel answer")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"answer": answer})
}

// handleTestEnergy sets the signed-in fighter's energy. AUTH_FAKE=1 only.
func (s *Server) handleTestEnergy(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Energy int `json:"energy"`
	}
	if err := decodeJSON(r, &body); err != nil || body.Energy < 0 {
		fail(w, http.StatusBadRequest, "energy is a number, 0 or more")
		return
	}
	if err := s.Store.SetFighterEnergy(r.Context(), u.ID, body.Energy, time.Now()); err != nil {
		s.failErr(w, err, "test energy")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// handleTestDuelHP sets the health in the learner's duel under way, for a
// browser test of the ultimate. AUTH_FAKE=1 only.
func (s *Server) handleTestDuelHP(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		HP int `json:"hp"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := s.Store.SetDuelHP(r.Context(), u.ID, body.HP); err != nil {
		s.duelRefusal(w, err, "test duel hp")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// handleTestDuelGrammar asks a grammar question from the bank in the duel
// under way, for a browser test. AUTH_FAKE=1 only.
func (s *Server) handleTestDuelGrammar(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	if err := s.Store.SetDuelGrammar(r.Context(), u.ID); err != nil {
		s.duelRefusal(w, err, "test duel grammar")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// handleTestFloor opens the tower up to a floor, for a browser test of the
// second chapter. AUTH_FAKE=1 only.
func (s *Server) handleTestFloor(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Floor int `json:"floor"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := s.Store.SetFighterFloor(r.Context(), u.ID, body.Floor); err != nil {
		s.failErr(w, err, "test floor")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

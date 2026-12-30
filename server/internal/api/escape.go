package api

import (
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/store"
)

// handleRooms is the rooms of Thoát khỏi phòng, and how far the learner is.
func (s *Server) handleRooms(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	list, err := s.Store.Rooms(r.Context(), u.ID, time.Now())
	if err != nil {
		s.failErr(w, err, "rooms")
		return
	}
	writeJSON(w, http.StatusOK, list)
}

// handleRoom is one room, as far as the learner has got in it.
func (s *Server) handleRoom(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	room, err := s.Store.Room(r.Context(), u.ID, chi.URLParam(r, "id"))
	if err != nil {
		s.failErr(w, err, "room")
		return
	}
	writeJSON(w, http.StatusOK, room)
}

// handleOpenLock tries an answer on one of a room's locks.
func (s *Server) handleOpenLock(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Lock   string `json:"lock"`
		Answer string `json:"answer"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	got, err := s.Store.OpenLock(r.Context(), u.ID, chi.URLParam(r, "id"), body.Lock, body.Answer, time.Now())
	if err != nil {
		s.failRoom(w, err)
		return
	}
	if got.Coins > 0 {
		s.logActivity(r.Context(), u.ID, store.ActGame)
	}
	writeJSON(w, http.StatusOK, got)
}

// handleHintLock gives the next hint for a lock.
func (s *Server) handleHintLock(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Lock string `json:"lock"`
		Have int    `json:"have"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	room, err := s.Store.HintLock(r.Context(), u.ID, chi.URLParam(r, "id"), body.Lock, body.Have)
	if err != nil {
		s.failRoom(w, err)
		return
	}
	writeJSON(w, http.StatusOK, room)
}

func (s *Server) failRoom(w http.ResponseWriter, err error) {
	if errors.Is(err, store.ErrNoLock) {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	s.failErr(w, err, "escape")
}

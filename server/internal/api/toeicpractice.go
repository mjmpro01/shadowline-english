package api

import (
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/store"
)

// handleToeicParts lists the seven parts with how far each is practised.
func (s *Server) handleToeicParts(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	parts, err := s.Store.ToeicPartCards(r.Context(), u.ID)
	if err != nil {
		s.failErr(w, err, "toeic parts")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"parts": parts})
}

// handleToeicPart is the next set of a part, without its answers.
func (s *Server) handleToeicPart(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	part, err := store.ParseToeicPart(chi.URLParam(r, "part"))
	if err != nil {
		fail(w, http.StatusNotFound, err.Error())
		return
	}
	set, err := s.Store.ToeicPartSet(r.Context(), u.ID, part)
	if err != nil {
		s.failErr(w, err, "toeic part")
		return
	}
	writeJSON(w, http.StatusOK, set)
}

// handleAnswerToeicPart marks one item of a set and answers with it whole.
func (s *Server) handleAnswerToeicPart(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Item    string         `json:"item"`
		Answers map[string]int `json:"answers"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	done, err := s.Store.PracticeToeicItem(r.Context(), u.ID, body.Item, body.Answers, time.Now())
	switch {
	case errors.Is(err, store.ErrNotFound):
		fail(w, http.StatusNotFound, "no such question to practise")
		return
	case errors.Is(err, store.ErrUnknownAnswer):
		failCode(w, http.StatusBadRequest, "test.badSheet", err.Error())
		return
	case err != nil:
		s.failErr(w, err, "toeic practice")
		return
	}
	if done.First {
		s.logActivity(r.Context(), u.ID, store.ActToeicPart)
	}
	writeJSON(w, http.StatusOK, done)
}

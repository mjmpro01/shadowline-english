package api

import (
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/store"
)

// "Từ vựng TOEIC": the topics, a topic's words and its next set, and a set's end.

func (s *Server) handleToeicTopics(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	topics, err := s.Store.ToeicTopics(r.Context(), u.ID, time.Now())
	if err != nil {
		s.failErr(w, err, "toeic topics")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"topics": topics, "setSize": store.ToeicSetSize})
}

func (s *Server) handleToeicTopic(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	topic, err := s.Store.ToeicTopic(r.Context(), u.ID, chi.URLParam(r, "topic"), time.Now())
	if errors.Is(err, store.ErrToeicTopic) {
		failCode(w, http.StatusNotFound, "toeic.noTopic", err.Error())
		return
	}
	if err != nil {
		s.failErr(w, err, "toeic topic")
		return
	}
	writeJSON(w, http.StatusOK, topic)
}

func (s *Server) handleFinishToeicWords(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Results []store.DailyResult `json:"results"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if len(body.Results) == 0 || len(body.Results) > store.ToeicSetSize {
		failCode(w, http.StatusBadRequest, "toeic.invalid", "one to ten results")
		return
	}
	done, err := s.Store.FinishToeicWords(r.Context(), u.ID, chi.URLParam(r, "topic"), body.Results, time.Now())
	switch {
	case errors.Is(err, store.ErrToeicTopic):
		failCode(w, http.StatusNotFound, "toeic.noTopic", err.Error())
		return
	case errors.Is(err, store.ErrNotInTopic):
		failCode(w, http.StatusBadRequest, "toeic.notInTopic", err.Error())
		return
	case err != nil:
		s.failErr(w, err, "finish toeic words")
		return
	}
	if done.First {
		s.logActivity(r.Context(), u.ID, store.ActToeicWords)
	}
	writeJSON(w, http.StatusOK, done)
}

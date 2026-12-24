package api

import (
	"errors"
	"net/http"
	"time"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/store"
)

// "Từ mới hôm nay": the day's new words, how many a day, and the quiz's end.

func (s *Server) handleDailyWords(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	day, err := s.Store.DailyWords(r.Context(), u.ID, time.Now())
	if err != nil {
		s.failErr(w, err, "daily words")
		return
	}
	writeJSON(w, http.StatusOK, day)
}

func (s *Server) handleDailyPrefs(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		PerDay int    `json:"perDay"`
		Level  string `json:"level"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	prefs, err := s.Store.SetDailyPrefs(r.Context(), u.ID, body.PerDay, body.Level)
	if errors.Is(err, store.ErrBadDailyPrefs) {
		failCode(w, http.StatusBadRequest, "daily.invalid", err.Error())
		return
	}
	if err != nil {
		s.failErr(w, err, "daily prefs")
		return
	}
	writeJSON(w, http.StatusOK, prefs)
}

func (s *Server) handleFinishDailyWords(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Results []store.DailyResult `json:"results"`
		// Wrong are the bank questions the quiz got wrong.
		Wrong []store.WrongAnswer `json:"wrong"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if len(body.Results) == 0 || len(body.Results) > 20 {
		failCode(w, http.StatusBadRequest, "daily.invalid", "one to twenty results")
		return
	}
	done, err := s.Store.FinishDailyWords(r.Context(), u.ID, body.Results, time.Now())
	if errors.Is(err, store.ErrNotToday) {
		failCode(w, http.StatusBadRequest, "daily.notToday", err.Error())
		return
	}
	if err != nil {
		s.failErr(w, err, "finish daily words")
		return
	}
	if done.First {
		s.logActivity(r.Context(), u.ID, store.ActDailyWords)
	}
	if len(body.Wrong) > 0 && len(body.Wrong) <= 5 {
		if err := s.Store.RecordDailyBankMistakes(r.Context(), u.ID, body.Wrong, time.Now()); err != nil {
			s.Log.Warn("daily words: bank mistakes", "err", err)
		}
	}
	writeJSON(w, http.StatusOK, done)
}

// handleDailyDictation is the learner having written today's example sentences
// down from hearing them, checked in the app. It counts once a day.
func (s *Server) handleDailyDictation(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Right  int      `json:"right"`
		Total  int      `json:"total"`
		Missed []string `json:"missed"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if body.Total < 1 || body.Total > 1000 || body.Right < 0 || body.Right > body.Total || len(body.Missed) > 100 {
		failCode(w, http.StatusBadRequest, "daily.invalid", "right is 0 to total, total 1 to 1000")
		return
	}
	first, err := s.Store.FinishDailyDictation(r.Context(), u.ID, body.Missed, time.Now())
	if errors.Is(err, store.ErrNotFinished) {
		failCode(w, http.StatusConflict, "daily.notFinished", err.Error())
		return
	}
	if err != nil {
		s.failErr(w, err, "daily dictation")
		return
	}
	if first {
		s.logActivity(r.Context(), u.ID, store.ActDailyDictation)
	}
	writeJSON(w, http.StatusOK, map[string]bool{"first": first})
}

package api

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/google/uuid"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/store"
)

// A learner's day: the goal, the streak and what is left to do, and the
// console's view of who comes back.

// logActivity counts a piece of learning toward the day. A failure here is
// logged, never the learner's problem: what they did is already kept.
func (s *Server) logActivity(ctx context.Context, user uuid.UUID, kind string) {
	if _, err := s.Store.LogActivity(context.WithoutCancel(ctx), user, kind, time.Now()); err != nil {
		s.Log.Warn("cannot record learning", "kind", kind, "user", user, "error", err)
	}
	// What was just done may have reached a milestone: unlocked now, so the
	// app can celebrate it on the screen the learner goes to next.
	s.syncAchievements(ctx, user)
}

func (s *Server) handleToday(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	today, err := s.Store.Today(r.Context(), u.ID, time.Now())
	if err != nil {
		s.failErr(w, err, "today")
		return
	}
	if today.NextClip != nil {
		today.NextClip.PosterURL = s.posterURL(r.Context(), *today.NextClip)
	}
	writeJSON(w, http.StatusOK, today)
}

func (s *Server) handleSetGoal(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		DailyPoints int `json:"dailyPoints"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := s.Store.SetGoal(r.Context(), u.ID, body.DailyPoints); err != nil {
		if errors.Is(err, store.ErrBadGoal) {
			failCode(w, http.StatusBadRequest, "goal.invalid", err.Error())
			return
		}
		s.failErr(w, err, "set goal")
		return
	}
	s.handleToday(w, r)
}

// handleGrowth is the console's Growth page: ?days= from 7 to 90, 30 unless
// said.
func (s *Server) handleGrowth(w http.ResponseWriter, r *http.Request) {
	days, ok := periodDays(w, r)
	if !ok {
		return
	}
	growth, err := s.Store.Growth(r.Context(), days, time.Now())
	if err != nil {
		s.failErr(w, err, "growth")
		return
	}
	writeJSON(w, http.StatusOK, growth)
}

// periodDays is ?days=, from 7 to 90, 30 unless said. Not ok is a request
// already refused.
func periodDays(w http.ResponseWriter, r *http.Request) (days int, ok bool) {
	v := r.URL.Query().Get("days")
	if v == "" {
		return 30, true
	}
	n, err := strconv.Atoi(v)
	if err != nil || n < 7 || n > 90 {
		fail(w, http.StatusBadRequest, "days is 7 to 90")
		return 0, false
	}
	return n, true
}

func (s *Server) handleTodaysQuestion(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	q, err := s.Store.TodaysQuestion(r.Context(), u.ID, time.Now())
	if err != nil {
		s.failErr(w, err, "today's question")
		return
	}
	writeJSON(w, http.StatusOK, q)
}

func (s *Server) handleAnswerTodaysQuestion(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Choice *int `json:"choice"`
	}
	if err := decodeJSON(r, &body); err != nil || body.Choice == nil {
		failCode(w, http.StatusBadRequest, "question.badChoice", "choose one of the options")
		return
	}
	q, err := s.Store.AnswerTodaysQuestion(r.Context(), u.ID, *body.Choice, time.Now())
	if errors.Is(err, store.ErrBadChoice) {
		failCode(w, http.StatusBadRequest, "question.badChoice", err.Error())
		return
	}
	if err != nil {
		s.failErr(w, err, "answer today's question")
		return
	}
	if q.First {
		s.logActivity(r.Context(), u.ID, store.ActDailyQuestion)
	}
	writeJSON(w, http.StatusOK, q)
}

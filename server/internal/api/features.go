package api

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/store"
)

// Which parts of the app learners open and use, counted by our own server and
// told to nobody else.

// recordUse counts a feature used. A failure is logged, never the learner's
// problem.
func (s *Server) recordUse(ctx context.Context, user uuid.UUID, feature string) {
	if err := s.Store.UsedFeature(context.WithoutCancel(ctx), user, feature, time.Now()); err != nil {
		s.Log.Warn("cannot count a feature used", "feature", feature, "user", user, "error", err)
	}
}

// used counts the feature as used each time the route answers without an error.
func (s *Server) used(feature string) func(http.Handler) http.Handler {
	if !store.KnownFeature(feature) {
		panic("used: no feature " + feature)
	}
	return s.usedBy(func(*http.Request) string { return feature })
}

// usedGame is used, for the one route every quick game shares.
func (s *Server) usedGame(next http.Handler) http.Handler {
	return s.usedBy(func(r *http.Request) string { return "game_" + chi.URLParam(r, "game") })(next)
}

func (s *Server) usedBy(feature func(*http.Request) string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ww := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
			next.ServeHTTP(ww, r)
			// 0 is an answer nobody wrote, which net/http sends as a 200.
			if ww.Status() >= http.StatusBadRequest {
				return
			}
			if u, ok := auth.UserFrom(r.Context()); ok {
				s.recordUse(r.Context(), u.ID, feature(r))
			}
		})
	}
}

// handleOpened counts a learner coming to a feature's screen.
func (s *Server) handleOpened(w http.ResponseWriter, r *http.Request) {
	u, _ := auth.UserFrom(r.Context())
	var body struct {
		Feature string `json:"feature"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if err := s.Store.OpenedFeature(r.Context(), u.ID, body.Feature, time.Now()); err != nil {
		if errors.Is(err, store.ErrNoFeature) {
			fail(w, http.StatusBadRequest, err.Error())
			return
		}
		s.failErr(w, err, "count a feature opened")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// handleFeatures is the console's Features page: ?days= from 7 to 90, 30
// unless said.
func (s *Server) handleFeatures(w http.ResponseWriter, r *http.Request) {
	days, ok := periodDays(w, r)
	if !ok {
		return
	}
	report, err := s.Store.FeatureReport(r.Context(), days, time.Now())
	if err != nil {
		s.failErr(w, err, "features")
		return
	}
	writeJSON(w, http.StatusOK, report)
}

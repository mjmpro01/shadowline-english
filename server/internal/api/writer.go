package api

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/shadowline/server/internal/store"
	"github.com/shadowline/server/internal/writer"
)

// writeTimeout is how long one run written from the console may take: a few
// answers of a few thousand tokens each.
const writeTimeout = 15 * time.Minute

func (s *Server) writerOn() bool { return s.Writer != nil && s.Writer.Model != nil }

func (s *Server) handleWriterStatus(w http.ResponseWriter, r *http.Request) {
	settings, err := s.Store.WriterSettings(r.Context())
	if err != nil {
		s.failErr(w, err, "writer settings")
		return
	}
	runs, err := s.Store.WriterRuns(r.Context(), 20)
	if err != nil {
		s.failErr(w, err, "writer runs")
		return
	}
	now := time.Now()
	spent, err := s.Store.WriterTokensSince(r.Context(), writer.DayStart(now))
	if err != nil {
		s.failErr(w, err, "writer tokens")
		return
	}
	week, err := s.Store.AgentPublishedSince(r.Context(), writer.WeekStart(now))
	if err != nil {
		s.failErr(w, err, "writer week")
		return
	}
	var next *time.Time
	if at := writer.NextSlot(settings, now); !at.IsZero() {
		next = &at
	}
	cap := 0
	if s.Writer != nil {
		cap = s.Writer.DailyTokens
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"configured": s.writerOn(), "settings": settings, "runs": runs, "nextSlot": next,
		"tokensToday": spent, "dailyTokens": cap, "publishedThisWeek": week,
	})
}

func (s *Server) handleWriterSettings(w http.ResponseWriter, r *http.Request) {
	var body store.WriterSettings
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	saved, err := s.Store.SaveWriterSettings(r.Context(), body)
	var bad store.ErrBadWriterSettings
	if errors.As(err, &bad) {
		failCode(w, http.StatusBadRequest, "writer.invalid", bad.Why)
		return
	}
	if err != nil {
		s.failErr(w, err, "save writer settings")
		return
	}
	writeJSON(w, http.StatusOK, saved)
}

// handleWriterRun writes an article now. It takes minutes, so it runs on after
// the answer: the console follows it in the list of runs.
func (s *Server) handleWriterRun(w http.ResponseWriter, r *http.Request) {
	if !s.writerOn() {
		failCode(w, http.StatusServiceUnavailable, "writer.off", "the writer has no model: set TUTOR_API_KEY and TUTOR_MODEL")
		return
	}
	started := make(chan error, 1)
	go func() {
		ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), writeTimeout)
		defer cancel()
		// The run's own row is written before the first question to the model;
		// a refusal (busy, off) comes back before that.
		_, err := s.Writer.Run(ctx, nil, "manual")
		select {
		case started <- err:
		default:
		}
		if err != nil && !errors.Is(err, writer.ErrBusy) && s.Log != nil {
			s.Log.Warn("writing an article failed", "error", err)
		}
	}()
	// A busy writer says so at once; otherwise the run is under way.
	select {
	case err := <-started:
		if errors.Is(err, writer.ErrBusy) {
			failCode(w, http.StatusConflict, "writer.busy", "the writer is writing already")
			return
		}
	case <-time.After(300 * time.Millisecond):
	}
	writeJSON(w, http.StatusAccepted, map[string]bool{"started": true})
}

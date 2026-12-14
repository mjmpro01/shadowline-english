// Command writer looks after the blog's content: it gathers the questions
// learners ask about English, once a day (internal/questions), and on the days
// and hour set in the console writes an article on the most asked one and
// publishes it (internal/writer); then it tells search engines about whatever
// changed on the blog (internal/indexing). See docs/blog.md.
//
// It runs beside the API, from the same image and the same environment. A
// source with nothing configured is left out; Stack Exchange needs nothing, so
// there is always something to gather.
package main

import (
	"context"
	"errors"
	"log/slog"
	"os"
	"os/signal"
	"sync/atomic"
	"syscall"
	"time"

	"github.com/shadowline/server/internal/config"
	"github.com/shadowline/server/internal/db"
	"github.com/shadowline/server/internal/indexing"
	"github.com/shadowline/server/internal/questions"
	"github.com/shadowline/server/internal/store"
	"github.com/shadowline/server/internal/telemetry"
	"github.com/shadowline/server/internal/version"
	"github.com/shadowline/server/internal/writer"
)

// Service is the name the writer beats under.
const Service = "writer"

// look is how often it checks whether a gather is due.
const look = 5 * time.Minute

func main() {
	log := telemetry.NewLogger()
	if err := run(log); err != nil {
		log.Error("writer stopped", "error", err)
		os.Exit(1)
	}
}

func run(log *slog.Logger) error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := db.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()
	// The API migrates; the writer only waits until it has.
	if err := db.Migrate(ctx, pool); err != nil {
		return err
	}
	st := store.New(pool)
	sources := questions.SourcesFrom(cfg)
	for _, s := range sources {
		if !s.Configured() {
			log.Info("question source is off", "source", s.Name(), "set", questions.Setting[s.Name()])
		}
	}

	w := writer.FromConfig(st, cfg)
	w.Log = log
	if w.Model == nil {
		log.Info("the writer has no model: set TUTOR_API_KEY (and TUTOR_MODEL, or WRITER_MODEL) to write articles")
	}

	ix := indexing.FromConfig(st, cfg)
	if ix.Google == nil {
		log.Info("search console is off: set GSC_CREDENTIALS_FILE and GSC_SITE to submit the blog's sitemap")
	}

	var busy atomic.Bool
	beat := func() {
		if err := st.Beat(ctx, Service, busy.Load(), version.Current(), version.Started); err != nil && ctx.Err() == nil {
			log.Warn("heartbeat failed", "error", err)
		}
	}
	go func() {
		tick := time.NewTicker(10 * time.Second)
		defer tick.Stop()
		for {
			beat()
			select {
			case <-ctx.Done():
				return
			case <-tick.C:
			}
		}
	}()
	log.Info("writer started")
	for {
		if err := gatherIfDue(ctx, st, sources, &busy, log); err != nil && ctx.Err() == nil {
			log.Warn("gathering questions failed", "error", err)
		}
		busy.Store(true)
		if _, err := w.Due(ctx); err != nil && ctx.Err() == nil {
			log.Warn("writing an article failed", "error", err)
		}
		busy.Store(false)
		// Search engines hear about what was published, edited or taken
		// down since the last pass, by the agent or in the console.
		if rep, err := ix.Run(ctx, false, time.Now()); err != nil && !errors.Is(err, indexing.ErrBusy) && ctx.Err() == nil {
			log.Warn("telling search engines failed", "error", err)
		} else if rep.Notified > 0 || rep.Inspected > 0 {
			log.Info("told search engines", "notified", rep.Notified, "inspected", rep.Inspected)
		}
		select {
		case <-ctx.Done():
			return nil
		case <-time.After(look):
		}
	}
}

func gatherIfDue(ctx context.Context, st *store.Store, sources []questions.Source, busy *atomic.Bool, log *slog.Logger) error {
	last, err := st.LastGather(ctx)
	if err != nil {
		return err
	}
	if !last.IsZero() && time.Since(last) < questions.Every {
		return nil
	}
	busy.Store(true)
	defer busy.Store(false)
	runs, err := questions.Gather(ctx, st, sources, time.Now())
	if errors.Is(err, questions.ErrBusy) {
		return nil
	}
	for _, r := range runs {
		log.Info("gathered questions", "source", r.Source, "ok", r.OK, "fetched", r.Fetched, "added", r.Added, "error", r.Error)
	}
	return err
}

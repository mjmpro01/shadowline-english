// Package store holds every SQL statement the server runs. Queries are written
// by hand rather than generated: there are five tables, and a generator would
// be one more tool to install before the schema can change.
package store

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Store struct {
	pool *pgxpool.Pool
}

func New(pool *pgxpool.Pool) *Store { return &Store{pool: pool} }

func (s *Store) Pool() *pgxpool.Pool { return s.pool }

// ErrNotFound lets handlers answer 404 without importing pgx.
var ErrNotFound = errors.New("not found")

func mapErr(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	return err
}

// inTx runs fn inside a transaction, rolling back on error. Used wherever two
// writes have to land together — a take and its scoring job, above all.
func (s *Store) inTx(ctx context.Context, fn func(pgx.Tx) error) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := fn(tx); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

// TruncateAll empties every table. Used by the test-only reset route; `cascade`
// covers the foreign keys, and restarting the identities keeps job ids
// predictable across a test run.
//
// Every table of data, that is: worker_heartbeats is left alone. It describes
// the processes running beside the server, not anything a test made, and
// emptying it made a cutter that was running read as never seen until its
// next beat.
func (s *Store) TruncateAll(ctx context.Context) error {
	// The worker may be writing a clip (a sentence or a listening script read
	// aloud) as the tables are emptied; Postgres then aborts one of the two
	// as a deadlock. The reset is the one worth trying again.
	var err error
	for try := 0; try < 5; try++ {
		if err = s.truncateAll(ctx); !isDeadlock(err) {
			return err
		}
		time.Sleep(time.Duration(50*(try+1)) * time.Millisecond)
	}
	return err
}

func isDeadlock(err error) bool {
	var pg *pgconn.PgError
	return errors.As(err, &pg) && pg.Code == "40P01"
}

func (s *Store) truncateAll(ctx context.Context) error {
	return s.inTx(ctx, func(tx pgx.Tx) error {
		// The tables the worker reads aloud from, first: a reset then waits for
		// a worker's transaction to end rather than meeting it halfway, each
		// holding a lock the other wants.
		if _, err := tx.Exec(ctx, `lock table wordbank, bank_items in exclusive mode`); err != nil {
			return err
		}
		return truncateTables(ctx, tx)
	})
}

func truncateTables(ctx context.Context, tx pgx.Tx) error {
	_, err := tx.Exec(ctx, `
		truncate users, playlists, clips, clip_sources, transcripts, takes, vocab_words,
		         scoring_jobs, cut_jobs, transcribe_jobs, dub_jobs, sessions, banners, dialogues,
		         articles, question_topics, questions, question_runs, writer_runs
		restart identity cascade;
		update writer_settings set enabled = false, per_week = 2, publish_days = '{2,5}', publish_hour = 8,
		       auto_publish = true`)
	return err
}

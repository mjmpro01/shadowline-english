// Package store holds every SQL statement the server runs. Queries are written
// by hand rather than generated: there are five tables, and a generator would
// be one more tool to install before the schema can change.
package store

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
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
	_, err := s.pool.Exec(ctx, `
		truncate users, playlists, clips, clip_sources, transcripts, takes, vocab_words,
		         scoring_jobs, cut_jobs, transcribe_jobs, dub_jobs, sessions, banners, dialogues,
		         articles, question_topics, questions, question_runs, writer_runs
		restart identity cascade;
		update writer_settings set enabled = false, per_week = 2, publish_days = '{2,5}', publish_hour = 8,
		       auto_publish = true`)
	return err
}

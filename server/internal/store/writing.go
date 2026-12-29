package store

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Luyện viết: each piece a learner wrote, with the tutor's marks, kept to be
// read again. The sentences the tutor corrected come back in Ôn lỗi sai.

// ActWriting is a writing marked: the day's first counts toward the goal.
const ActWriting = "writing"

// FromWriting is a sentence corrected in a writing.
const FromWriting = "writing"

// WritingSummary is one writing, as the list shows it.
type WritingSummary struct {
	ID        uuid.UUID `json:"id"`
	Task      string    `json:"task"`
	Kind      string    `json:"kind"`
	Title     string    `json:"title"`
	Words     int       `json:"words"`
	Score     int       `json:"score"`
	CreatedAt time.Time `json:"createdAt"`
}

// Writing is one writing with what was asked and the marks.
type Writing struct {
	WritingSummary
	Prompt   string          `json:"prompt"`
	Body     string          `json:"body"`
	Feedback json.RawMessage `json:"feedback"`
}

// NewWriting is a writing marked, to keep.
type NewWriting struct {
	Task, Kind, Title, Prompt, Body string
	Words, Score                    int
	Feedback                        any
	// Corrected are the sentences to come back in the review.
	Corrected []NewMistake
}

const writingSummaryColumns = `id, task, kind, title, words, score, created_at`

func scanWritingSummary(row pgx.Row, w *WritingSummary, more ...any) error {
	return row.Scan(append([]any{&w.ID, &w.Task, &w.Kind, &w.Title, &w.Words, &w.Score, &w.CreatedAt}, more...)...)
}

// SaveWriting keeps a marked writing and its corrected sentences, together,
// and says whether it is the learner's first writing of the day.
func (s *Store) SaveWriting(ctx context.Context, user uuid.UUID, in NewWriting, now time.Time) (Writing, bool, error) {
	var out Writing
	first := false
	feedback, err := json.Marshal(in.Feedback)
	if err != nil {
		return out, false, err
	}
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		_, start, end := VietnamDay(now)
		if err := tx.QueryRow(ctx, `
			select not exists (select 1 from writings where user_id = $1 and created_at >= $2 and created_at < $3)`,
			user, start, end).Scan(&first); err != nil {
			return err
		}
		if err := scanWritingSummary(tx.QueryRow(ctx, `
			insert into writings (user_id, task, kind, title, prompt, body, words, score, feedback, created_at)
			values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
			returning `+writingSummaryColumns+`, prompt, body, feedback`,
			user, in.Task, in.Kind, in.Title, in.Prompt, in.Body, in.Words, in.Score, feedback, now),
			&out.WritingSummary, &out.Prompt, &out.Body, &out.Feedback); err != nil {
			return err
		}
		return recordMistakes(ctx, tx, user, in.Corrected, now)
	})
	return out, first, err
}

// Writings is a learner's writings, the latest first.
func (s *Store) Writings(ctx context.Context, user uuid.UUID, limit int) ([]WritingSummary, error) {
	rows, err := s.pool.Query(ctx, `select `+writingSummaryColumns+` from writings
		where user_id = $1 order by created_at desc limit $2`, user, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []WritingSummary{}
	for rows.Next() {
		var w WritingSummary
		if err := scanWritingSummary(rows, &w); err != nil {
			return nil, err
		}
		out = append(out, w)
	}
	return out, rows.Err()
}

// Writing is one of the learner's writings.
func (s *Store) Writing(ctx context.Context, user, id uuid.UUID) (Writing, error) {
	var out Writing
	err := scanWritingSummary(s.pool.QueryRow(ctx, `select `+writingSummaryColumns+`, prompt, body, feedback
		from writings where id = $1 and user_id = $2`, id, user),
		&out.WritingSummary, &out.Prompt, &out.Body, &out.Feedback)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, ErrNotFound
	}
	return out, err
}

// ExportWritings is every writing of a learner, whole, oldest first.
func (s *Store) ExportWritings(ctx context.Context, user uuid.UUID) ([]Writing, error) {
	rows, err := s.pool.Query(ctx, `select `+writingSummaryColumns+`, prompt, body, feedback
		from writings where user_id = $1 order by created_at`, user)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Writing, error) {
		var w Writing
		err := scanWritingSummary(row, &w.WritingSummary, &w.Prompt, &w.Body, &w.Feedback)
		return w, err
	})
}

// DeleteWriting removes one of the learner's writings. The sentences it put in
// the review stay there: they are the learner's mistakes, wherever made.
func (s *Store) DeleteWriting(ctx context.Context, user, id uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `delete from writings where id = $1 and user_id = $2`, id, user)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

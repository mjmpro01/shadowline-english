package store

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Luyện nói: each answer a learner gave out loud. The scoring worker listens
// to what is pending and leaves it heard (scoring/shadowline/speaking.py); the
// API marks what is heard.

// ActSpeaking is a spoken answer marked: the day's first counts toward the
// goal.
const ActSpeaking = "speaking"

// FromSpeaking is a sentence corrected, or a word not heard, in an answer.
const FromSpeaking = "speaking"

// Where a spoken answer stands.
const (
	SpeakingPending = "pending"
	SpeakingHeard   = "heard"
	SpeakingMarked  = "marked"
	SpeakingFailed  = "failed"
)

// ErrSpeakingBusy is an answer that cannot be marked now: not heard yet, being
// marked already, or never going to be.
var ErrSpeakingBusy = errors.New("this answer is not waiting to be marked")

// markingFor is how long one marking holds an answer: longer than the tutor is
// waited for, so only a marking that died is taken over.
const markingFor = 5 * time.Minute

// SpeakingSummary is one spoken answer, as the list shows it.
type SpeakingSummary struct {
	ID        uuid.UUID `json:"id"`
	Task      string    `json:"task"`
	Kind      string    `json:"kind"`
	Title     string    `json:"title"`
	Status    string    `json:"status"`
	Score     *int      `json:"score"`
	CreatedAt time.Time `json:"createdAt"`
}

// Speaking is one spoken answer with what was heard and the marks.
type Speaking struct {
	SpeakingSummary
	Prompt     string  `json:"prompt"`
	Error      string  `json:"error"`
	Seconds    float64 `json:"seconds"`
	Transcript string  `json:"transcript"`
	// Words is which words of a text read aloud were heard.
	Words    json.RawMessage `json:"words"`
	Feedback json.RawMessage `json:"feedback"`
	AudioKey string          `json:"-"`
	// Line is the text that was to be read aloud, "" for the other kinds.
	Line string `json:"-"`
}

// NewSpeaking is an answer recorded, to be listened to.
type NewSpeaking struct {
	Task, Kind, Title, Prompt, Line, AudioKey string
}

const speakingSummaryColumns = `id, task, kind, title, status, score, created_at`
const speakingColumns = speakingSummaryColumns + `, prompt, error, seconds, transcript, words, feedback, audio_key, line`

func scanSpeakingSummary(row pgx.Row, s *SpeakingSummary, more ...any) error {
	return row.Scan(append([]any{&s.ID, &s.Task, &s.Kind, &s.Title, &s.Status, &s.Score, &s.CreatedAt}, more...)...)
}

func scanSpeaking(row pgx.Row) (Speaking, error) {
	var out Speaking
	err := scanSpeakingSummary(row, &out.SpeakingSummary, &out.Prompt, &out.Error, &out.Seconds,
		&out.Transcript, &out.Words, &out.Feedback, &out.AudioKey, &out.Line)
	return out, mapErr(err)
}

// CreateSpeaking keeps a recording for the worker to listen to.
func (s *Store) CreateSpeaking(ctx context.Context, user uuid.UUID, in NewSpeaking) (Speaking, error) {
	return scanSpeaking(s.pool.QueryRow(ctx, `
		insert into speakings (user_id, task, kind, title, prompt, line, audio_key)
		values ($1, $2, $3, $4, $5, $6, $7)
		returning `+speakingColumns,
		user, in.Task, in.Kind, in.Title, in.Prompt, in.Line, in.AudioKey))
}

// Speakings is a learner's spoken answers, the latest first. A mock test's are
// with the test (Mock).
func (s *Store) Speakings(ctx context.Context, user uuid.UUID, limit int) ([]SpeakingSummary, error) {
	rows, err := s.pool.Query(ctx, `select `+speakingSummaryColumns+` from speakings
		where user_id = $1 and mock_id is null order by created_at desc limit $2`, user, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []SpeakingSummary{}
	for rows.Next() {
		var one SpeakingSummary
		if err := scanSpeakingSummary(rows, &one); err != nil {
			return nil, err
		}
		out = append(out, one)
	}
	return out, rows.Err()
}

// Speaking is one of the learner's spoken answers.
func (s *Store) Speaking(ctx context.Context, user, id uuid.UUID) (Speaking, error) {
	return scanSpeaking(s.pool.QueryRow(ctx, `select `+speakingColumns+`
		from speakings where id = $1 and user_id = $2`, id, user))
}

// StartMarking takes an answer that has been heard, to mark it: one marking at
// a time, so an answer open twice does not ask the tutor twice.
func (s *Store) StartMarking(ctx context.Context, user, id uuid.UUID, now time.Time) (Speaking, error) {
	out, err := scanSpeaking(s.pool.QueryRow(ctx, `
		update speakings set marking_at = $3
		where id = $1 and user_id = $2 and status = 'heard' and mock_id is null
		  and (marking_at is null or marking_at < $4)
		returning `+speakingColumns, id, user, now, now.Add(-markingFor)))
	if errors.Is(err, ErrNotFound) {
		if _, found := s.Speaking(ctx, user, id); found != nil {
			return out, found
		}
		return out, ErrSpeakingBusy
	}
	return out, err
}

// StopMarking lets go of an answer the tutor did not mark, to try again.
func (s *Store) StopMarking(ctx context.Context, id uuid.UUID) error {
	_, err := s.pool.Exec(ctx, `update speakings set marking_at = null where id = $1`, id)
	return err
}

// FinishMarking keeps an answer's marks (feedback nil for a text read aloud)
// with what comes back in the review, and says whether it is the first answer
// the learner has had marked today.
func (s *Store) FinishMarking(ctx context.Context, user, id uuid.UUID, score int, feedback any, review []NewMistake, now time.Time) (Speaking, bool, error) {
	var out Speaking
	first := false
	var marks []byte
	if feedback != nil {
		var err error
		if marks, err = json.Marshal(feedback); err != nil {
			return out, false, err
		}
	}
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		_, start, end := VietnamDay(now)
		if err := tx.QueryRow(ctx, `
			select not exists (select 1 from speakings
				where user_id = $1 and status = 'marked' and marking_at >= $2 and marking_at < $3)`,
			user, start, end).Scan(&first); err != nil {
			return err
		}
		var err error
		// marking_at stays, as when it was marked.
		out, err = scanSpeaking(tx.QueryRow(ctx, `
			update speakings set status = 'marked', score = $3, feedback = $4, marking_at = $5
			where id = $1 and user_id = $2 and status = 'heard'
			returning `+speakingColumns, id, user, score, marks, now))
		if err != nil {
			return err
		}
		return recordMistakes(ctx, tx, user, review, now)
	})
	return out, first, err
}

// ExportSpeakings is every spoken answer of a learner, whole, oldest first.
func (s *Store) ExportSpeakings(ctx context.Context, user uuid.UUID) ([]Speaking, error) {
	rows, err := s.pool.Query(ctx, `select `+speakingColumns+` from speakings
		where user_id = $1 order by created_at`, user)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (Speaking, error) { return scanSpeaking(row) })
}

// DeleteSpeaking removes one of the learner's spoken answers and answers with
// its recording's key, for the caller to delete. What it put in the review
// stays there.
func (s *Store) DeleteSpeaking(ctx context.Context, user, id uuid.UUID) (string, error) {
	var key string
	err := s.pool.QueryRow(ctx, `delete from speakings where id = $1 and user_id = $2 and mock_id is null returning audio_key`,
		id, user).Scan(&key)
	return key, mapErr(err)
}

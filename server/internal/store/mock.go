package store

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Thi thử Nói và Viết: each paper a learner sat (tutor.MockPapers), with its
// marks. A speaking paper's recordings are rows of speakings.

// ActMock is a mock test marked: the day's first counts toward the goal.
const ActMock = "mock"

// Where a mock test stands.
const (
	MockOpen   = "open"
	MockMarked = "marked"
)

// ErrMockBusy is a mock test that cannot be marked or answered now: a
// recording not heard yet, a marking under way, or marks already given.
var ErrMockBusy = errors.New("this test is not waiting to be marked")

// MockSummary is one mock test, as the list shows it.
type MockSummary struct {
	ID        uuid.UUID `json:"id"`
	Paper     string    `json:"paper"`
	Skill     string    `json:"skill"`
	Status    string    `json:"status"`
	Score     *int      `json:"score"`
	CreatedAt time.Time `json:"createdAt"`
}

// Mock is one mock test with its answers and marks.
type Mock struct {
	MockSummary
	// Texts is what was written, by question number.
	Texts  map[int]string  `json:"texts"`
	Report json.RawMessage `json:"report"`
	// Answers are the recordings, by question number.
	Answers []MockAnswer `json:"answers"`
}

// MockAnswer is one recording of a speaking test.
type MockAnswer struct {
	Number int `json:"number"`
	// ID is the recording's, to play it back.
	ID         uuid.UUID       `json:"id"`
	Status     string          `json:"status"`
	Error      string          `json:"error"`
	Seconds    float64         `json:"seconds"`
	Transcript string          `json:"transcript"`
	Words      json.RawMessage `json:"words"`
	Line       string          `json:"-"`
}

const mockSummaryColumns = `id, paper, skill, status, score, created_at`
const mockColumns = mockSummaryColumns + `, texts, report`

func scanMockSummary(row pgx.Row, m *MockSummary, more ...any) error {
	return row.Scan(append([]any{&m.ID, &m.Paper, &m.Skill, &m.Status, &m.Score, &m.CreatedAt}, more...)...)
}

func scanMock(row pgx.Row) (Mock, error) {
	out := Mock{Answers: []MockAnswer{}}
	err := scanMockSummary(row, &out.MockSummary, &out.Texts, &out.Report)
	return out, mapErr(err)
}

// CreateMock starts a mock test; a writing one comes with all its texts.
func (s *Store) CreateMock(ctx context.Context, user uuid.UUID, paper, skill string, texts map[int]string) (Mock, error) {
	if texts == nil {
		texts = map[int]string{}
	}
	return scanMock(s.pool.QueryRow(ctx, `
		insert into mocks (user_id, paper, skill, texts) values ($1, $2, $3, $4)
		returning `+mockColumns, user, paper, skill, texts))
}

// Mocks is a learner's mock tests, the latest first.
func (s *Store) Mocks(ctx context.Context, user uuid.UUID, limit int) ([]MockSummary, error) {
	rows, err := s.pool.Query(ctx, `select `+mockSummaryColumns+` from mocks
		where user_id = $1 order by created_at desc limit $2`, user, limit)
	if err != nil {
		return nil, err
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (MockSummary, error) {
		var m MockSummary
		err := scanMockSummary(row, &m)
		return m, err
	})
	if out == nil {
		out = []MockSummary{}
	}
	return out, err
}

// Mock is one of the learner's mock tests, with its recordings.
func (s *Store) Mock(ctx context.Context, user, id uuid.UUID) (Mock, error) {
	out, err := scanMock(s.pool.QueryRow(ctx, `select `+mockColumns+` from mocks where id = $1 and user_id = $2`, id, user))
	if err != nil {
		return out, err
	}
	out.Answers, err = s.mockAnswers(ctx, id)
	return out, err
}

func (s *Store) mockAnswers(ctx context.Context, id uuid.UUID) ([]MockAnswer, error) {
	rows, err := s.pool.Query(ctx, `
		select mock_number, id, status, error, seconds, transcript, words, line
		from speakings where mock_id = $1 order by mock_number`, id)
	if err != nil {
		return nil, err
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (MockAnswer, error) {
		var a MockAnswer
		err := row.Scan(&a.Number, &a.ID, &a.Status, &a.Error, &a.Seconds, &a.Transcript, &a.Words, &a.Line)
		return a, err
	})
	if out == nil {
		out = []MockAnswer{}
	}
	return out, err
}

// AnswerMock keeps the recording of one question. A question is answered once:
// kept is false when it already had an answer, sent again because the first
// reply was lost, and the caller deletes the new recording.
func (s *Store) AnswerMock(ctx context.Context, user, mock uuid.UUID, number int, in NewSpeaking) (kept bool, err error) {
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		var status string
		if err := tx.QueryRow(ctx, `select status from mocks where id = $1 and user_id = $2 and skill = 'speaking' for update`,
			mock, user).Scan(&status); err != nil {
			return mapErr(err)
		}
		if status != MockOpen {
			return ErrMockBusy
		}
		tag, err := tx.Exec(ctx, `
			insert into speakings (user_id, task, kind, title, prompt, line, audio_key, mock_id, mock_number)
			values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
			on conflict (mock_id, mock_number) where mock_id is not null do nothing`,
			user, in.Task, in.Kind, in.Title, in.Prompt, in.Line, in.AudioKey, mock, number)
		kept = err == nil && tag.RowsAffected() == 1
		return err
	})
	return kept, err
}

// StartMockMarking takes a mock test to mark it, once every recording has been
// listened to: one marking at a time, as StartMarking.
func (s *Store) StartMockMarking(ctx context.Context, user, id uuid.UUID, now time.Time) (Mock, error) {
	out, err := scanMock(s.pool.QueryRow(ctx, `
		update mocks set marking_at = $3
		where id = $1 and user_id = $2 and status = 'open'
		  and (marking_at is null or marking_at < $4)
		  and not exists (select 1 from speakings where mock_id = $1 and status = 'pending')
		returning `+mockColumns, id, user, now, now.Add(-markingFor)))
	if errors.Is(err, ErrNotFound) {
		if _, found := s.Mock(ctx, user, id); found != nil {
			return out, found
		}
		return out, ErrMockBusy
	}
	if err != nil {
		return out, err
	}
	out.Answers, err = s.mockAnswers(ctx, id)
	return out, err
}

// StopMockMarking lets go of a mock test that was not marked, to try again.
func (s *Store) StopMockMarking(ctx context.Context, id uuid.UUID) error {
	_, err := s.pool.Exec(ctx, `update mocks set marking_at = null where id = $1`, id)
	return err
}

// FinishMock keeps a mock test's marks with what comes back in the review, and
// says whether it is the first the learner has had marked today.
func (s *Store) FinishMock(ctx context.Context, user, id uuid.UUID, score int, report any, review []NewMistake, now time.Time) (Mock, bool, error) {
	var out Mock
	first := false
	marks, err := json.Marshal(report)
	if err != nil {
		return out, false, err
	}
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		_, start, end := VietnamDay(now)
		if err := tx.QueryRow(ctx, `
			select not exists (select 1 from mocks where user_id = $1 and marked_at >= $2 and marked_at < $3)`,
			user, start, end).Scan(&first); err != nil {
			return err
		}
		var err error
		out, err = scanMock(tx.QueryRow(ctx, `
			update mocks set status = 'marked', score = $3, report = $4, marked_at = $5
			where id = $1 and user_id = $2 and status = 'open'
			returning `+mockColumns, id, user, score, marks, now))
		if err != nil {
			return err
		}
		return recordMistakes(ctx, tx, user, review, now)
	})
	if err != nil {
		return out, false, err
	}
	out.Answers, err = s.mockAnswers(ctx, id)
	return out, first, err
}

// ExportMocks is every mock test of a learner, whole, oldest first. Their
// recordings are among the spoken answers.
func (s *Store) ExportMocks(ctx context.Context, user uuid.UUID) ([]Mock, error) {
	rows, err := s.pool.Query(ctx, `select `+mockColumns+` from mocks where user_id = $1 order by created_at`, user)
	if err != nil {
		return nil, err
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (Mock, error) { return scanMock(row) })
	if err != nil {
		return nil, err
	}
	for i := range out {
		if out[i].Answers, err = s.mockAnswers(ctx, out[i].ID); err != nil {
			return nil, err
		}
	}
	return out, nil
}

// DeleteMock removes one of the learner's mock tests and answers with its
// recordings' keys, for the caller to delete.
func (s *Store) DeleteMock(ctx context.Context, user, id uuid.UUID) ([]string, error) {
	var keys []string
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		// Held, so no answer arrives between reading the keys and deleting.
		var held uuid.UUID
		if err := tx.QueryRow(ctx, `select id from mocks where id = $1 and user_id = $2 for update`, id, user).Scan(&held); err != nil {
			return mapErr(err)
		}
		rows, err := tx.Query(ctx, `select audio_key from speakings where mock_id = $1`, id)
		if err != nil {
			return err
		}
		if keys, err = pgx.CollectRows(rows, pgx.RowTo[string]); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `delete from mocks where id = $1`, id)
		return err
	})
	return keys, err
}

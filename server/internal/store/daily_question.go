package store

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shadowline/server/internal/bank"
)

// Câu hỏi hôm nay: one of the bank's grammar and vocabulary questions a day,
// at the learner's path level, answered once. A right answer is a point
// toward the day's goal; a wrong one goes to the review.

// ActDailyQuestion is the day's question answered right.
const ActDailyQuestion = "daily_question"

// dailyQuestionFresh is how many days a question is not asked again.
const dailyQuestionFresh = 60

// ErrBadChoice is an answer that is not one of the question's options.
var ErrBadChoice = errors.New("that is not one of the options")

// DailyQuestion is the day's question. The answer and why come only once it
// has been answered.
type DailyQuestion struct {
	Day     string   `json:"day"`
	ID      string   `json:"id"`
	Level   string   `json:"level"`
	Stem    string   `json:"stem"`
	Options []string `json:"options"`
	// Chosen is the option the learner chose; nil before they answer.
	Chosen  *int   `json:"chosen"`
	Answer  *int   `json:"answer,omitempty"`
	Explain string `json:"explain,omitempty"`
	// First is an answer that counted: the day's first, and right.
	First bool `json:"first,omitempty"`
}

// dailyQuestionLevel is the bank's level for the learner: their path's, A1
// before it.
func (s *Store) dailyQuestionLevel(ctx context.Context, user uuid.UUID, now time.Time) (string, error) {
	p, err := s.PathOf(ctx, user, now)
	if err != nil {
		return "", err
	}
	if level := BankLevel(p.Level); level != "" {
		return level, nil
	}
	return "A1", nil
}

// TodaysQuestion is the learner's question for today, drawn the first time it
// is asked for.
func (s *Store) TodaysQuestion(ctx context.Context, user uuid.UUID, now time.Time) (DailyQuestion, error) {
	day, _, _ := VietnamDay(now)
	for range 2 {
		q, ok, err := s.loadDailyQuestion(ctx, s.pool, user, day, false)
		if err != nil || ok {
			return q, err
		}
		if err := s.drawDailyQuestion(ctx, user, day, now); err != nil {
			return q, err
		}
	}
	return DailyQuestion{}, errors.New("no question for today")
}

func (s *Store) drawDailyQuestion(ctx context.Context, user uuid.UUID, day string, now time.Time) error {
	level, err := s.dailyQuestionLevel(ctx, user, now)
	if err != nil {
		return err
	}
	var recent []string
	rows, err := s.pool.Query(ctx, `
		select item_id from daily_questions where user_id = $1 and day > $2::date - $3::int`, user, day, dailyQuestionFresh)
	if err != nil {
		return err
	}
	if recent, err = pgx.CollectRows(rows, pgx.RowTo[string]); err != nil {
		return err
	}
	picked, err := s.BankPick(ctx, BankPickQuery{Level: level, N: 1, Exclude: recent})
	if err != nil {
		return err
	}
	if len(picked) == 0 {
		// Every question asked lately: any of the level will do.
		if picked, err = s.BankPick(ctx, BankPickQuery{Level: level, N: 1}); err != nil || len(picked) == 0 {
			return errors.Join(err, errors.New("the bank has no questions at "+level))
		}
	}
	// A question dropped from the bank is drawn again; two requests at once
	// keep the first.
	_, err = s.pool.Exec(ctx, `
		insert into daily_questions (user_id, day, item_id) values ($1, $2, $3)
		on conflict (user_id, day) do update set item_id = excluded.item_id
		where daily_questions.chosen is null
		  and not exists (select 1 from bank_items b where b.id = daily_questions.item_id)`,
		user, day, picked[0].ID)
	return err
}

// loadDailyQuestion reads the day's question; ok is false when there is none
// yet, or its bank question is gone and it was not answered.
func (s *Store) loadDailyQuestion(ctx context.Context, q bankQuerier, user uuid.UUID, day string, lock bool) (DailyQuestion, bool, error) {
	out := DailyQuestion{Day: day}
	var raw []byte
	var level *string
	sql := `
		select d.item_id, d.chosen, b.level, b.content from daily_questions d
		left join bank_items b on b.id = d.item_id
		where d.user_id = $1 and d.day = $2`
	if lock {
		sql += ` for update of d`
	}
	err := q.QueryRow(ctx, sql, user, day).Scan(&out.ID, &out.Chosen, &level, &raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, false, nil
	}
	if err != nil {
		return out, false, err
	}
	if raw == nil || level == nil {
		return out, false, nil
	}
	var it bank.Item
	if err := json.Unmarshal(raw, &it); err != nil {
		return out, false, err
	}
	out.Level, out.Stem, out.Options = *level, it.Stem, it.Options
	if out.Chosen != nil {
		answer := it.Answer
		out.Answer, out.Explain = &answer, it.Explain
	}
	return out, true, nil
}

// AnswerTodaysQuestion answers the day's question. Only the first answer
// counts: a second gets the first one back. A right first answer is First, for
// the caller to log; a wrong one goes to the review.
func (s *Store) AnswerTodaysQuestion(ctx context.Context, user uuid.UUID, choice int, now time.Time) (DailyQuestion, error) {
	day, _, _ := VietnamDay(now)
	out, err := s.TodaysQuestion(ctx, user, now)
	if err != nil {
		return out, err
	}
	if out.Chosen != nil {
		return out, nil
	}
	if choice < 0 || choice >= len(out.Options) {
		return out, ErrBadChoice
	}
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		q, ok, err := s.loadDailyQuestion(ctx, tx, user, day, true)
		if err != nil {
			return err
		}
		if !ok {
			return errors.New("today's question went away")
		}
		out = q
		if q.Chosen != nil {
			return nil // answered meanwhile
		}
		if _, err := tx.Exec(ctx, `update daily_questions set chosen = $3, answered_at = $4 where user_id = $1 and day = $2`,
			user, day, choice, now); err != nil {
			return err
		}
		if out, ok, err = s.loadDailyQuestion(ctx, tx, user, day, false); err != nil || !ok {
			return errors.Join(err, errors.New("today's question went away"))
		}
		if choice == *out.Answer {
			out.First = true
			return nil
		}
		missed, err := bankMistakes(ctx, tx, []WrongAnswer{{Kind: MistakeBank, Item: out.ID}}, "", FromDaily)
		if err != nil {
			return err
		}
		return recordMistakes(ctx, tx, user, missed, now)
	})
	return out, err
}

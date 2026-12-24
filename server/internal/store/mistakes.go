package store

import (
	"context"
	"encoding/json"
	"errors"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// A learner's mistakes: every wrong answer worth coming back to, from every
// part of the app, in one place, for a short review each day. An item comes
// back the next day, then after 1, 3 and 7 days while it is answered right;
// three right in a row and it is learned. A wrong answer starts it over.

// Mistake kinds: what the review asks.
const (
	MistakeMeaning = "meaning" // what a word means
	MistakeLine    = "line"    // a sentence put back in order
	MistakeSpell   = "spell"   // a word written down from hearing it
	MistakeSay     = "say"     // a word said aloud
)

// Where a mistake was made.
const (
	FromPath      = "path"
	FromExam      = "exam"
	FromDaily     = "daily"
	FromDuel      = "duel"
	FromDictation = "dictation"
	FromTake      = "take"
)

// MistakesLearned is how many right answers in a row make an item learned.
const MistakesLearned = 3

// MistakeReviewSize is how many items one review asks at most.
const MistakeReviewSize = 12

// mistakesPerCall caps what one answer sheet can add.
const mistakesPerCall = 30

// mistakeSpacing is when a right answer brings an item back: after the first,
// the second, the third (which learns it).
var mistakeSpacing = []time.Duration{24 * time.Hour, 3 * 24 * time.Hour, 7 * 24 * time.Hour}

// ErrNotYours is a review answer for an item that is not the learner's, or
// not due.
var ErrNotYours = errors.New("that mistake is not one of yours to review")

// MistakeDetail is what the review shows with an item: its meaning, how it
// sounds, an example; a line's translation; the clip it was heard in.
type MistakeDetail struct {
	MeaningVi string     `json:"meaningVi,omitempty"`
	IPA       string     `json:"ipa,omitempty"`
	Example   string     `json:"example,omitempty"`
	ExampleVi string     `json:"exampleVi,omitempty"`
	Vi        string     `json:"vi,omitempty"`
	ClipID    *uuid.UUID `json:"clipId,omitempty"`
	// A bank question (kind bank): its sentence with the gap, the options,
	// the right one, and why.
	Prompt  string   `json:"prompt,omitempty"`
	Options []string `json:"options,omitempty"`
	Answer  string   `json:"answer,omitempty"`
	Explain string   `json:"explain,omitempty"`
}

// NewMistake is one wrong answer to remember.
type NewMistake struct {
	Kind   string
	Item   string
	Source string
	Detail MistakeDetail
}

// Mistake is one remembered.
type Mistake struct {
	ID          int64         `json:"id"`
	Kind        string        `json:"kind"`
	Item        string        `json:"item"`
	Source      string        `json:"source"`
	Detail      MistakeDetail `json:"detail"`
	Misses      int           `json:"misses"`
	Streak      int           `json:"streak"`
	DueAt       time.Time     `json:"dueAt"`
	LastWrongAt time.Time     `json:"lastWrongAt"`
	ResolvedAt  *time.Time    `json:"resolvedAt"`
}

// WrongAnswer is a quiz answer a learner got wrong, as the app reports it:
// a word whose meaning was missed, or a line.
type WrongAnswer struct {
	Kind string `json:"kind"`
	Item string `json:"item"`
}

// spellable is a word worth writing down again: letters, an apostrophe or a
// hyphen, not too long.
var spellable = regexp.MustCompile(`^[a-z][a-z'-]{0,29}$`)

// SpellWord is a word as it is kept for spelling, or "" for one that is not a
// word.
func SpellWord(w string) string {
	w = strings.Trim(strings.ToLower(strings.TrimSpace(w)), ".,!?;:\"“”‘’()")
	w = strings.ReplaceAll(w, "’", "'")
	if !spellable.MatchString(w) {
		return ""
	}
	return w
}

// recordMistakes remembers wrong answers, in the transaction that saw them.
// One already remembered is missed once more, back to the start of its
// spacing, due now, and no longer learned.
func recordMistakes(ctx context.Context, tx pgx.Tx, user uuid.UUID, ms []NewMistake, now time.Time) error {
	seen := map[string]bool{}
	n := 0
	for _, m := range ms {
		item := strings.TrimSpace(m.Item)
		if m.Kind != MistakeLine {
			item = strings.ToLower(item)
		}
		key := m.Kind + "\x00" + item
		if item == "" || seen[key] || len(item) > 300 {
			continue
		}
		seen[key] = true
		if n++; n > mistakesPerCall {
			break
		}
		detail, err := json.Marshal(m.Detail)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			insert into mistakes (user_id, kind, item, detail, source, due_at, first_at, last_wrong_at)
			values ($1, $2, $3, $4, $5, $6, $6, $6)
			on conflict (user_id, kind, item) do update set
			  misses = mistakes.misses + 1,
			  streak = 0,
			  detail = mistakes.detail || excluded.detail,
			  source = excluded.source,
			  due_at = excluded.due_at,
			  last_wrong_at = excluded.last_wrong_at,
			  resolved_at = null`,
			user, m.Kind, item, detail, m.Source, now); err != nil {
			return err
		}
	}
	return nil
}

// RecordMistakes remembers wrong answers on their own.
func (s *Store) RecordMistakes(ctx context.Context, user uuid.UUID, ms []NewMistake, now time.Time) error {
	if len(ms) == 0 {
		return nil
	}
	return s.inTx(ctx, func(tx pgx.Tx) error { return recordMistakes(ctx, tx, user, ms, now) })
}

const mistakeColumns = `id, kind, item, source, detail, misses, streak, due_at, last_wrong_at, resolved_at`

func scanMistakes(rows pgx.Rows) ([]Mistake, error) {
	defer rows.Close()
	out := []Mistake{}
	for rows.Next() {
		var m Mistake
		var detail []byte
		if err := rows.Scan(&m.ID, &m.Kind, &m.Item, &m.Source, &detail, &m.Misses, &m.Streak, &m.DueAt, &m.LastWrongAt, &m.ResolvedAt); err != nil {
			return nil, err
		}
		if err := json.Unmarshal(detail, &m.Detail); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

// MistakeOption is a word and its meaning, for the review's wrong options.
type MistakeOption struct {
	Word      string `json:"word"`
	MeaningVi string `json:"meaningVi"`
}

// MistakeReview is the day's review: what is due, words to make wrong
// options from, and how the learner stands.
type MistakeReview struct {
	Items  []Mistake       `json:"items"`
	Extras []MistakeOption `json:"extras"`
	// Due is how many are due now (Items is at most MistakeReviewSize of
	// them); Open is every one not yet learned; LearnedWeek is those
	// learned in the last seven days.
	Due         int `json:"due"`
	Open        int `json:"open"`
	LearnedWeek int `json:"learnedWeek"`
}

// MistakesDue counts the items due now.
func (s *Store) MistakesDue(ctx context.Context, user uuid.UUID, now time.Time) (int, error) {
	var n int
	err := s.pool.QueryRow(ctx, `
		select count(*)::int from mistakes
		where user_id = $1 and resolved_at is null and due_at <= $2`, user, now).Scan(&n)
	return n, err
}

// ReviewOf is the learner's review now: the most missed first, then the ones
// waiting longest.
func (s *Store) ReviewOf(ctx context.Context, user uuid.UUID, now time.Time) (MistakeReview, error) {
	out := MistakeReview{Extras: []MistakeOption{}}
	rows, err := s.pool.Query(ctx, `
		select `+mistakeColumns+` from mistakes
		where user_id = $1 and resolved_at is null and due_at <= $2
		order by misses desc, due_at, id
		limit $3`, user, now, MistakeReviewSize)
	if err != nil {
		return out, err
	}
	if out.Items, err = scanMistakes(rows); err != nil {
		return out, err
	}
	if err := s.pool.QueryRow(ctx, `
		select count(*) filter (where resolved_at is null and due_at <= $2)::int,
		       count(*) filter (where resolved_at is null)::int,
		       count(*) filter (where resolved_at >= $2 - interval '7 days')::int
		from mistakes where user_id = $1`, user, now).Scan(&out.Due, &out.Open, &out.LearnedWeek); err != nil {
		return out, err
	}
	// Other words of the bank, for options that are wrong.
	extras, err := s.pool.Query(ctx, `
		select word, meaning_vi from wordbank
		where meaning_vi <> '' order by random() limit 16`)
	if err != nil {
		return out, err
	}
	defer extras.Close()
	for extras.Next() {
		var o MistakeOption
		if err := extras.Scan(&o.Word, &o.MeaningVi); err != nil {
			return out, err
		}
		out.Extras = append(out.Extras, o)
	}
	return out, extras.Err()
}

// ReviewAnswer is one item of a review, answered.
type ReviewAnswer struct {
	ID    int64 `json:"id"`
	Right bool  `json:"right"`
}

// ReviewFinish is what a review did.
type ReviewFinish struct {
	// Learned is items answered right for the third time in a row.
	Learned int `json:"learned"`
	Right   int `json:"right"`
	Total   int `json:"total"`
	// Due is what is still due now.
	Due int `json:"due"`
	// First is the day's first review: the one that counts toward the goal.
	First bool `json:"first"`
}

// FinishReview records a review's answers. Only items of the learner's that
// are due count; any other refuses the whole review.
func (s *Store) FinishReview(ctx context.Context, user uuid.UUID, answers []ReviewAnswer, now time.Time) (ReviewFinish, error) {
	var out ReviewFinish
	if len(answers) == 0 || len(answers) > MistakeReviewSize*2 {
		return out, ErrNotYours
	}
	_, start, end := VietnamDay(now)
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `
			select not exists (select 1 from learning_events
			  where user_id = $1 and kind = $2 and at >= $3 and at < $4)`,
			user, ActMistakeReview, start, end).Scan(&out.First); err != nil {
			return err
		}
		done := map[int64]bool{}
		for _, a := range answers {
			if done[a.ID] {
				continue
			}
			done[a.ID] = true
			var streak int
			if err := tx.QueryRow(ctx, `
				select streak from mistakes
				where id = $1 and user_id = $2 and resolved_at is null and due_at <= $3
				for update`, a.ID, user, now).Scan(&streak); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					return ErrNotYours
				}
				return err
			}
			out.Total++
			if !a.Right {
				// Back tomorrow, from the start.
				if _, err := tx.Exec(ctx, `
					update mistakes set streak = 0, misses = misses + 1, last_wrong_at = $2, due_at = $3
					where id = $1`, a.ID, now, end); err != nil {
					return err
				}
				continue
			}
			out.Right++
			streak++
			if streak >= MistakesLearned {
				out.Learned++
				if _, err := tx.Exec(ctx, `
					update mistakes set streak = $2, resolved_at = $3 where id = $1`, a.ID, streak, now); err != nil {
					return err
				}
				continue
			}
			if _, err := tx.Exec(ctx, `
				update mistakes set streak = $2, due_at = $3 where id = $1`,
				a.ID, streak, now.Add(mistakeSpacing[streak-1])); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return out, err
	}
	out.Due, err = s.MistakesDue(ctx, user, now)
	return out, err
}

// MistakesPage is the learner's list: those still to learn first, newest
// mistake first, then the learned.
func (s *Store) Mistakes(ctx context.Context, user uuid.UUID, limit, offset int) ([]Mistake, error) {
	rows, err := s.pool.Query(ctx, `
		select `+mistakeColumns+` from mistakes where user_id = $1
		order by (resolved_at is not null), last_wrong_at desc, id desc
		limit $2 offset $3`, user, limit, offset)
	if err != nil {
		return nil, err
	}
	return scanMistakes(rows)
}

// DismissMistake marks one as learned without reviewing it.
func (s *Store) DismissMistake(ctx context.Context, user uuid.UUID, id int64, now time.Time) error {
	tag, err := s.pool.Exec(ctx, `
		update mistakes set resolved_at = $3 where id = $1 and user_id = $2 and resolved_at is null`, id, user, now)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// lessonMistakes turns a lesson's or exam's wrong answers into mistakes,
// keeping only words and lines that are really in it.
func lessonMistakes(wrong []WrongAnswer, entries []PathLessonWord, lines []PathLineLike, source string) []NewMistake {
	words := map[string]PathLessonWord{}
	for _, e := range entries {
		words[strings.ToLower(e.Word)] = e
	}
	byEn := map[string]PathLineLike{}
	for _, l := range lines {
		byEn[strings.TrimSpace(l.En)] = l
	}
	out := []NewMistake{}
	for _, w := range wrong {
		switch w.Kind {
		case MistakeMeaning:
			e, ok := words[strings.ToLower(strings.TrimSpace(w.Item))]
			if !ok {
				continue
			}
			out = append(out, NewMistake{Kind: MistakeMeaning, Item: e.Word, Source: source, Detail: entryDetail(e.WordbankEntry)})
		case MistakeLine:
			l, ok := byEn[strings.TrimSpace(w.Item)]
			if !ok {
				continue
			}
			out = append(out, NewMistake{Kind: MistakeLine, Item: l.En, Source: source, Detail: MistakeDetail{Vi: l.Vi}})
		}
	}
	return out
}

// PathLineLike is a line of a dialogue: its English and its translation.
type PathLineLike struct {
	En string
	Vi string
}

func entryDetail(e WordbankEntry) MistakeDetail {
	return MistakeDetail{MeaningVi: e.MeaningVi, IPA: e.IPA, Example: e.Example, ExampleVi: e.ExampleVi}
}

// wordMistake is a word-bank word whose meaning was missed, with what the
// bank says about it; a word the bank does not have keeps what it was given.
func wordMistake(ctx context.Context, tx pgx.Tx, word, source string, fallback MistakeDetail) (NewMistake, error) {
	m := NewMistake{Kind: MistakeMeaning, Item: strings.ToLower(word), Source: source, Detail: fallback}
	var d MistakeDetail
	err := tx.QueryRow(ctx, `
		select w.meaning_vi, coalesce(g.ipa, ''), w.example, w.example_vi
		from wordbank w left join glosses g on g.word = w.word
		where w.word = $1`, strings.ToLower(word)).Scan(&d.MeaningVi, &d.IPA, &d.Example, &d.ExampleVi)
	if errors.Is(err, pgx.ErrNoRows) {
		return m, nil
	}
	if err != nil {
		return m, err
	}
	m.Detail = d
	return m, nil
}

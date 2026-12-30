package store

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shadowline/server/internal/look"
)

// Nhìn là hiểu: lessons of actions in pictures, and those a learner has done.

// ErrLookResult is a result that no play of the lesson could come to.
var ErrLookResult = errors.New("that is not a result of this lesson")

// LookCard is a lesson in the list.
type LookCard struct {
	ID    string       `json:"id"`
	Level string       `json:"level"`
	Title look.Text    `json:"title"`
	Cover look.Picture `json:"cover"`
	// Words is what it teaches.
	Words []string `json:"words"`
	// Stars is the best it was done, null while never finished.
	Stars *int `json:"stars"`
}

// LookList is every lesson, and whether today's coins are earned.
type LookList struct {
	Units []LookCard `json:"units"`
	Paid  bool       `json:"paid"`
	Coins int        `json:"coins"`
}

// LookUnit is a lesson to do.
type LookUnit struct {
	look.Unit
	// Known are actions of the lessons done before it, which come back in it.
	Known []look.Verb `json:"known"`
}

// LookDone is what finishing a lesson came to.
type LookDone struct {
	Stars int `json:"stars"`
	Coins int `json:"coins"`
	// Next is the lesson to go on to, "" after the last.
	Next string `json:"next"`
}

func lookStars(ctx context.Context, q reader, user uuid.UUID) (map[string]int, error) {
	rows, err := q.Query(ctx, `select unit_id, stars from look_units where user_id = $1`, user)
	if err != nil {
		return nil, err
	}
	out := map[string]int{}
	var id string
	var stars int
	_, err = pgx.ForEachRow(rows, []any{&id, &stars}, func() error {
		out[id] = stars
		return nil
	})
	return out, err
}

const lookPaidToday = `select exists (select 1 from look_units where user_id = $1 and last_at >= $2 and last_at < $3)`

// LookUnits is every lesson, and how the learner did in each.
func (s *Store) LookUnits(ctx context.Context, user uuid.UUID, now time.Time) (LookList, error) {
	out := LookList{Units: []LookCard{}, Coins: activityPoints[ActGame]}
	done, err := lookStars(ctx, s.pool, user)
	if err != nil {
		return out, err
	}
	for _, u := range look.All {
		c := LookCard{ID: u.ID, Level: u.Level, Title: u.Title, Cover: u.Cover}
		for _, v := range u.Verbs {
			c.Words = append(c.Words, v.Base)
		}
		if stars, ok := done[u.ID]; ok {
			c.Stars = &stars
		}
		out.Units = append(out.Units, c)
	}
	_, start, end := VietnamDay(now)
	err = s.pool.QueryRow(ctx, lookPaidToday, user, start, end).Scan(&out.Paid)
	return out, err
}

// practiceOf is the questions on every lesson done, or ErrNotFound before the
// first.
func practiceOf(done map[string]int) (look.Unit, error) {
	out := look.Unit{ID: look.Practice, Story: []look.Line{}}
	for _, u := range look.All {
		if _, ok := done[u.ID]; ok {
			out.Level, out.Cover = u.Level, u.Cover
			out.Verbs = append(out.Verbs, u.Verbs...)
		}
	}
	if out.Verbs == nil {
		return out, ErrNotFound
	}
	return out, nil
}

// LookUnit is one lesson, or the practice.
func (s *Store) LookUnit(ctx context.Context, user uuid.UUID, id string) (LookUnit, error) {
	done, err := lookStars(ctx, s.pool, user)
	if err != nil {
		return LookUnit{}, err
	}
	if id == look.Practice {
		u, err := practiceOf(done)
		return LookUnit{Unit: u, Known: []look.Verb{}}, err
	}
	at := look.Index(id)
	if at < 0 {
		return LookUnit{}, ErrNotFound
	}
	out := LookUnit{Unit: look.All[at], Known: []look.Verb{}}
	for _, u := range look.All[:at] {
		if _, ok := done[u.ID]; ok {
			out.Known = append(out.Known, u.Verbs...)
		}
	}
	return out, nil
}

// FinishLook keeps a finished lesson: how many of its questions were missed at
// first, and which of its actions those were about, which go to Ôn lỗi sai.
func (s *Store) FinishLook(ctx context.Context, user uuid.UUID, id string, slips int, missed []string, now time.Time) (LookDone, error) {
	var out LookDone
	var unit look.Unit
	if at := look.Index(id); at >= 0 {
		unit = look.All[at]
		if at+1 < len(look.All) {
			out.Next = look.All[at+1].ID
		}
	} else {
		if id != look.Practice {
			return out, ErrNotFound
		}
		done, err := lookStars(ctx, s.pool, user)
		if err != nil {
			return out, err
		}
		if unit, err = practiceOf(done); err != nil {
			return out, err
		}
	}
	if slips < 0 || slips > 100 || len(missed) > len(unit.Verbs) {
		return out, ErrLookResult
	}
	var ms []NewMistake
	for _, one := range missed {
		v := unit.Verb(one)
		if v == nil {
			return out, ErrLookResult
		}
		d := MistakeDetail{MeaningVi: v.Vi}
		d.Example = look.Told(one)
		ms = append(ms, NewMistake{Kind: MistakeMeaning, Item: strings.ToLower(v.Base), Source: FromGame, Detail: d})
	}
	out.Stars = look.Stars(slips)
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		// One of a learner's games at a time, so a day pays once.
		if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtext('game' || $1::text))`, user); err != nil {
			return err
		}
		_, start, end := VietnamDay(now)
		var paid bool
		if err := tx.QueryRow(ctx, lookPaidToday, user, start, end).Scan(&paid); err != nil {
			return err
		}
		if !paid {
			out.Coins = activityPoints[ActGame]
		}
		if _, err := tx.Exec(ctx, `
			insert into look_units (user_id, unit_id, stars, last_at) values ($1, $2, $3, $4)
			on conflict (user_id, unit_id) do update set stars = greatest(look_units.stars, excluded.stars),
				plays = look_units.plays + 1, last_at = excluded.last_at`, user, id, out.Stars, now); err != nil {
			return err
		}
		return recordMistakes(ctx, tx, user, ms, now)
	})
	return out, err
}

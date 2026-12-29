package store

import (
	"context"
	"encoding/json"
	"errors"
	"strconv"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shadowline/server/internal/bank"
)

// Luyện từng Part: a few items of one TOEIC part, each explained as soon as it
// is answered. They come from the mini tests alone, so a full test still asks
// questions the learner has not seen the answers to.

// ActToeicPart is practice by part: the day's first few questions count toward
// the goal, once.
const ActToeicPart = "toeic_part"

// toeicPartGoal is how many questions in a day make that.
const toeicPartGoal = 5

// ErrToeicPart is a part the test does not have.
var ErrToeicPart = errors.New("TOEIC Listening and Reading has parts 1 to 7")

// toeicPartSet is how many items a set has, by part: some ten questions, or
// what takes about as long.
var toeicPartSet = map[int]int{1: 6, 2: 10, 3: 3, 4: 3, 5: 10, 6: 2, 7: 3}

// miniItems is the mini tests' items, by part.
const miniItems = `
	select p.key::int as part, x.id
	from bank_tests t, jsonb_each(t.sections->'parts') p, jsonb_array_elements_text(p.value) x(id)
	where t.level = 'TOEIC' and coalesce(t.sections->>'form', '') <> 'full'`

// ToeicPartCard is a part and how far the learner has practised it.
type ToeicPartCard struct {
	Part      int  `json:"part"`
	Listening bool `json:"listening"`
	Items     int  `json:"items"`
	Seen      int  `json:"seen"`
	// Got of Asked is the questions of the items seen, as last answered.
	Got   int `json:"got"`
	Asked int `json:"asked"`
}

// ToeicPartCards is the seven parts.
func (s *Store) ToeicPartCards(ctx context.Context, user uuid.UUID) ([]ToeicPartCard, error) {
	rows, err := s.pool.Query(ctx, `
		select m.part, count(*)::int, count(p.item_id)::int, coalesce(sum(p.got), 0)::int, coalesce(sum(p.asked), 0)::int
		from (`+miniItems+`) m left join toeic_practice p on p.user_id = $1 and p.item_id = m.id
		group by m.part order by m.part`, user)
	if err != nil {
		return nil, err
	}
	out, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (ToeicPartCard, error) {
		var c ToeicPartCard
		err := row.Scan(&c.Part, &c.Items, &c.Seen, &c.Got, &c.Asked)
		c.Listening = c.Part <= 4
		return c, err
	})
	if out == nil {
		out = []ToeicPartCard{}
	}
	return out, err
}

// ToeicPartSet is the next items of a part to practise: those never practised
// first, in no order, then those last got wrong, then the longest ago.
func (s *Store) ToeicPartSet(ctx context.Context, user uuid.UUID, part int) (BankPart, error) {
	size, ok := toeicPartSet[part]
	if !ok {
		return BankPart{}, ErrToeicPart
	}
	rows, err := s.pool.Query(ctx, `
		select i.content from (`+miniItems+`) m
		join bank_items i on i.id = m.id
		left join toeic_practice p on p.user_id = $1 and p.item_id = m.id
		where m.part = $2
		order by p.item_id is not null, p.got = p.asked, p.last_at, random() limit $3`, user, part, size)
	if err != nil {
		return BankPart{}, err
	}
	items, err := pgx.CollectRows(rows, scanBankItem)
	if err != nil {
		return BankPart{}, err
	}
	ids := make([]string, len(items))
	for i, it := range items {
		ids[i] = it.ID
	}
	clips, err := s.bankClips(ctx, ids)
	if err != nil {
		return BankPart{}, err
	}
	out := BankPart{Part: part, Listening: bank.ToeicParts[part-1].Listening, Items: []BankToeicItem{}}
	for _, it := range items {
		out.Items = append(out.Items, toeicAsked(it, out.Listening, clips))
	}
	return out, nil
}

func scanBankItem(row pgx.CollectableRow) (bank.Item, error) {
	var it bank.Item
	var raw []byte
	if err := row.Scan(&raw); err != nil {
		return it, err
	}
	return it, json.Unmarshal(raw, &it)
}

// ToeicPracticed is an item marked, whole: its answers, why, and what was
// heard.
type ToeicPracticed struct {
	Item  bank.Item `json:"item"`
	Got   int       `json:"got"`
	Asked int       `json:"asked"`
	// First is that this item made the day's practice count toward the goal.
	First bool `json:"-"`
}

// PracticeToeicItem marks one item of a set. What is left unanswered is wrong.
func (s *Store) PracticeToeicItem(ctx context.Context, user uuid.UUID, id string, answers map[string]int, now time.Time) (ToeicPracticed, error) {
	var out ToeicPracticed
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `select content from bank_items where id = $1 and id in (select m.id from (`+miniItems+`) m)`, id)
		if err != nil {
			return err
		}
		if out.Item, err = pgx.CollectExactlyOneRow(rows, scanBankItem); err != nil {
			return mapErr(err)
		}
		it := out.Item
		right := map[string]int{it.ID: it.Answer}
		if len(it.Questions) > 0 {
			right = map[string]int{}
			for _, q := range it.Questions {
				right[q.ID] = q.Answer
			}
		}
		for q, chosen := range answers {
			answer, known := right[q]
			if !known {
				return ErrUnknownAnswer
			}
			if chosen == answer {
				out.Got++
			}
		}
		out.Asked = len(right)
		if _, err := tx.Exec(ctx, `
			insert into toeic_practice (user_id, item_id, got, asked, last_at) values ($1, $2, $3, $4, $5)
			on conflict (user_id, item_id) do update set got = excluded.got, asked = excluded.asked,
				times = toeic_practice.times + 1, last_at = excluded.last_at`,
			user, id, out.Got, out.Asked, now); err != nil {
			return err
		}
		// A part 5 sentence comes back in Ôn lỗi sai, as from a test.
		if it.Type == bank.TypeGV && out.Got == 0 {
			if err := recordMistakes(ctx, tx, user, []NewMistake{bankMistake(it)}, now); err != nil {
				return err
			}
		}
		_, start, end := VietnamDay(now)
		return tx.QueryRow(ctx, `
			select coalesce((select sum(asked) from toeic_practice where user_id = $1 and last_at >= $3 and last_at < $4), 0) >= $5
			  and not exists (select 1 from learning_events where user_id = $1 and kind = $2 and at >= $3 and at < $4)`,
			user, ActToeicPart, start, end, toeicPartGoal).Scan(&out.First)
	})
	return out, err
}

// ParseToeicPart reads a part from a path: "1" to "7".
func ParseToeicPart(s string) (int, error) {
	part, err := strconv.Atoi(s)
	if err != nil || toeicPartSet[part] == 0 {
		return 0, ErrToeicPart
	}
	return part, nil
}

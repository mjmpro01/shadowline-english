package store

import (
	"context"
	"encoding/json"
	"errors"
	"math/rand/v2"
	"slices"
	"sort"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shadowline/server/internal/bank"
)

// Luyện theo Part: one TOEIC part practised at a time, from the bank's TOEIC
// items. Each item is checked as soon as it is answered, with its answers and
// explanations; the learner's record of each item decides what comes next.

// ActToeicPart is a part practice set finished: the day's first counts toward
// the goal.
const ActToeicPart = "toeic_part"

// FromToeicPart is a mistake made practising a part.
const FromToeicPart = "toeic_part"

// The two ways of drawing a set.
const (
	PracticeNew   = "new"   // items not seen yet first, then the longest unseen
	PracticeWrong = "wrong" // the items last answered wrong
)

// ToeicPracticeSize is how many items a set of each part has. Part 7 is
// counted in questions instead: ToeicPracticeP7 at least.
var ToeicPracticeSize = map[int]int{1: 6, 2: 10, 3: 3, 4: 3, 5: 15, 6: 2}

// ToeicPracticeP7 is the fewest questions a part 7 set asks.
const ToeicPracticeP7 = 8

var (
	ErrToeicPart     = errors.New("no such part")
	ErrPracticeMode  = errors.New("no such way of practising")
	ErrNothingToRedo = errors.New("nothing answered wrong in this part")
	ErrNotInPractice = errors.New("item not in this set")
	ErrChecked       = errors.New("item checked already")
)

// ToeicPartCard is one part as the learner stands with it.
type ToeicPartCard struct {
	Part  int `json:"part"`
	Total int `json:"total"` // items in the bank
	Seen  int `json:"seen"`  // items practised at least once
	Asked int `json:"asked"` // questions answered, in all
	Right int `json:"right"`
	Redo  int `json:"redo"` // items last answered wrong
	// SetSize is how many items a set draws; for part 7, how many questions
	// at least.
	SetSize int `json:"setSize"`
}

// ToeicCheck is one item checked: in full, with the answers given.
type ToeicCheck struct {
	Item    bank.Item      `json:"item"`
	Answers map[string]int `json:"answers"`
	Right   int            `json:"right"`
	Asked   int            `json:"asked"`
}

// ToeicPractice is a set: its items as asked, and those checked so far.
type ToeicPractice struct {
	ID      int64                 `json:"id"`
	Part    int                   `json:"part"`
	Mode    string                `json:"mode"`
	Items   []BankToeicItem       `json:"items"`
	Checked map[string]ToeicCheck `json:"checked"`
	Done    bool                  `json:"done"`
}

// ToeicChecked is what checking an item answers: the item in full, and where
// the set stands.
type ToeicChecked struct {
	ToeicCheck
	Done bool `json:"done"`
	// First is the day's first set finished: the one that earns the points.
	First      bool  `json:"first"`
	SetRight   int   `json:"setRight"`
	SetAsked   int   `json:"setAsked"`
	PracticeID int64 `json:"practiceId"`
}

func listeningPart(part int) bool { return part <= 4 }

// ToeicPracticeParts is the seven parts with the learner's record of each.
func (s *Store) ToeicPracticeParts(ctx context.Context, user uuid.UUID) ([]ToeicPartCard, error) {
	out := make([]ToeicPartCard, 7)
	for i := range out {
		out[i] = ToeicPartCard{Part: i + 1, SetSize: ToeicPracticeSize[i+1]}
	}
	out[6].SetSize = ToeicPracticeP7
	rows, err := s.pool.Query(ctx, `
		select (content->>'part')::int, count(*)::int from bank_items
		where level = 'TOEIC' group by 1`)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var part, n int
		if err := rows.Scan(&part, &n); err != nil {
			rows.Close()
			return nil, err
		}
		if part >= 1 && part <= 7 {
			out[part-1].Total = n
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	rows, err = s.pool.Query(ctx, `
		select part, count(*)::int, coalesce(sum(asked), 0)::int, coalesce(sum(right_count), 0)::int,
		       (count(*) filter (where not last_right))::int
		from toeic_practice_items where user_id = $1 group by part`, user)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var part, seen, asked, right, redo int
		if err := rows.Scan(&part, &seen, &asked, &right, &redo); err != nil {
			return nil, err
		}
		if part >= 1 && part <= 7 {
			c := &out[part-1]
			c.Seen, c.Asked, c.Right, c.Redo = seen, asked, right, redo
		}
	}
	return out, rows.Err()
}

type practiceCandidate struct {
	item bank.Item
	seen *time.Time
}

// StartToeicPractice draws a set of one part and keeps it.
func (s *Store) StartToeicPractice(ctx context.Context, user uuid.UUID, part int, mode string, now time.Time) (ToeicPractice, error) {
	if part < 1 || part > 7 {
		return ToeicPractice{}, ErrToeicPart
	}
	if mode != PracticeNew && mode != PracticeWrong {
		return ToeicPractice{}, ErrPracticeMode
	}
	rows, err := s.pool.Query(ctx, `
		select b.content, p.seen_at from bank_items b
		left join toeic_practice_items p on p.item_id = b.id and p.user_id = $1
		where b.level = 'TOEIC' and (b.content->>'part')::int = $2
		  and ($3 = 'new' or p.last_right = false)`, user, part, mode)
	if err != nil {
		return ToeicPractice{}, err
	}
	var all []practiceCandidate
	for rows.Next() {
		var raw []byte
		var c practiceCandidate
		if err := rows.Scan(&raw, &c.seen); err != nil {
			rows.Close()
			return ToeicPractice{}, err
		}
		if err := json.Unmarshal(raw, &c.item); err != nil {
			rows.Close()
			return ToeicPractice{}, err
		}
		all = append(all, c)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return ToeicPractice{}, err
	}
	if len(all) == 0 {
		if mode == PracticeWrong {
			return ToeicPractice{}, ErrNothingToRedo
		}
		return ToeicPractice{}, ErrToeicPart
	}
	picked := pickPractice(all, part)
	ids := make([]string, len(picked))
	for i, it := range picked {
		ids[i] = it.ID
	}
	out := ToeicPractice{Part: part, Mode: mode, Checked: map[string]ToeicCheck{}}
	if err := s.pool.QueryRow(ctx, `
		insert into toeic_practice (user_id, part, mode, item_ids, created_at) values ($1, $2, $3, $4, $5)
		returning id`, user, part, mode, ids, now).Scan(&out.ID); err != nil {
		return ToeicPractice{}, err
	}
	out.Items, err = s.askPractice(ctx, picked, part)
	return out, err
}

// pickPractice orders the candidates, unseen first in a random order, then
// the longest unseen, and takes a set's worth.
func pickPractice(all []practiceCandidate, part int) []bank.Item {
	rand.Shuffle(len(all), func(i, j int) { all[i], all[j] = all[j], all[i] })
	sort.SliceStable(all, func(i, j int) bool {
		a, b := all[i].seen, all[j].seen
		switch {
		case a == nil || b == nil:
			return a == nil && b != nil
		default:
			return a.Before(*b)
		}
	})
	var out []bank.Item
	questions := 0
	for _, c := range all {
		if part == 7 {
			if questions >= ToeicPracticeP7 {
				break
			}
		} else if len(out) >= ToeicPracticeSize[part] {
			break
		}
		out = append(out, c.item)
		questions += len(bank.AskedOf(c.item))
	}
	return out
}

// askPractice is the items as asked, with their audio where it exists.
func (s *Store) askPractice(ctx context.Context, items []bank.Item, part int) ([]BankToeicItem, error) {
	clips := map[string]uuid.UUID{}
	if listeningPart(part) {
		ids := make([]string, len(items))
		for i, it := range items {
			ids[i] = it.ID
		}
		rows, err := s.pool.Query(ctx, `select item_id, clip_id from bank_audio where item_id = any($1)`, ids)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var id string
			var clip uuid.UUID
			if err := rows.Scan(&id, &clip); err != nil {
				rows.Close()
				return nil, err
			}
			clips[id] = clip
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}
	out := make([]BankToeicItem, len(items))
	for i, it := range items {
		var c *uuid.UUID
		if clip, ok := clips[it.ID]; ok {
			c = &clip
		}
		out[i] = askToeicItem(it, listeningPart(part), c)
	}
	return out, nil
}

// loadPracticeItems reads the bank items of a set, in its order.
func loadPracticeItems(ctx context.Context, q bankQuerier, ids []string) ([]bank.Item, error) {
	rows, err := q.Query(ctx, `select content from bank_items where id = any($1)`, ids)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	byID := map[string]bank.Item{}
	for rows.Next() {
		var raw []byte
		if err := rows.Scan(&raw); err != nil {
			return nil, err
		}
		var it bank.Item
		if err := json.Unmarshal(raw, &it); err != nil {
			return nil, err
		}
		byID[it.ID] = it
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	out := make([]bank.Item, 0, len(ids))
	for _, id := range ids {
		if it, ok := byID[id]; ok {
			out = append(out, it)
		}
	}
	return out, nil
}

// ToeicPracticeSession is a set as it stands: to pick up again after a reload.
func (s *Store) ToeicPracticeSession(ctx context.Context, user uuid.UUID, id int64) (ToeicPractice, error) {
	out := ToeicPractice{ID: id, Checked: map[string]ToeicCheck{}}
	var ids []string
	var finished *time.Time
	err := s.pool.QueryRow(ctx, `
		select part, mode, item_ids, finished_at from toeic_practice where id = $1 and user_id = $2`,
		id, user).Scan(&out.Part, &out.Mode, &ids, &finished)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, ErrNotFound
	}
	if err != nil {
		return out, err
	}
	out.Done = finished != nil
	items, err := loadPracticeItems(ctx, s.pool, ids)
	if err != nil {
		return out, err
	}
	if out.Items, err = s.askPractice(ctx, items, out.Part); err != nil {
		return out, err
	}
	full := map[string]bank.Item{}
	for _, it := range items {
		full[it.ID] = it
	}
	rows, err := s.pool.Query(ctx, `
		select item_id, answers, right_count, asked from toeic_practice_checks where practice_id = $1`, id)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var item string
		var raw []byte
		var c ToeicCheck
		if err := rows.Scan(&item, &raw, &c.Right, &c.Asked); err != nil {
			return out, err
		}
		if err := json.Unmarshal(raw, &c.Answers); err != nil {
			return out, err
		}
		c.Item = full[item]
		out.Checked[item] = c
	}
	return out, rows.Err()
}

// CheckToeicPractice marks one item of a set, keeps the learner's record of
// it, and sends a part 5 item answered wrong to Ôn lỗi sai. The last item
// checked finishes the set.
func (s *Store) CheckToeicPractice(ctx context.Context, user uuid.UUID, id int64, itemID string,
	answers map[string]int, now time.Time) (ToeicChecked, error) {
	out := ToeicChecked{PracticeID: id}
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		var part int
		var ids []string
		err := tx.QueryRow(ctx, `
			select part, item_ids from toeic_practice where id = $1 and user_id = $2 for update`,
			id, user).Scan(&part, &ids)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		if !slices.Contains(ids, itemID) {
			return ErrNotInPractice
		}
		var checked bool
		if err := tx.QueryRow(ctx, `
			select exists (select 1 from toeic_practice_checks where practice_id = $1 and item_id = $2)`,
			id, itemID).Scan(&checked); err != nil {
			return err
		}
		if checked {
			return ErrChecked
		}
		items, err := loadPracticeItems(ctx, tx, []string{itemID})
		if err != nil {
			return err
		}
		if len(items) == 0 {
			return ErrNotInPractice
		}
		it := items[0]
		asked := bank.AskedOf(it)
		known := map[string]bool{}
		for _, q := range asked {
			known[q.ID] = true
		}
		kept := map[string]int{}
		for q, choice := range answers {
			if !known[q] {
				return ErrUnknownAnswer
			}
			kept[q] = choice
		}
		right := 0
		for _, q := range asked {
			if got, ok := kept[q.ID]; ok && got == q.Answer {
				right++
			}
		}
		out.ToeicCheck = ToeicCheck{Item: it, Answers: kept, Right: right, Asked: len(asked)}
		raw, _ := json.Marshal(kept)
		if _, err := tx.Exec(ctx, `
			insert into toeic_practice_checks (practice_id, item_id, answers, right_count, asked, checked_at)
			values ($1, $2, $3, $4, $5, $6)`, id, itemID, raw, right, len(asked), now); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `
			insert into toeic_practice_items (user_id, item_id, part, asked, right_count, last_right, seen_at)
			values ($1, $2, $3, $4, $5, $6, $7)
			on conflict (user_id, item_id) do update set
			  asked = toeic_practice_items.asked + excluded.asked,
			  right_count = toeic_practice_items.right_count + excluded.right_count,
			  last_right = excluded.last_right, seen_at = excluded.seen_at`,
			user, itemID, part, len(asked), right, right == len(asked), now); err != nil {
			return err
		}
		if it.Type == bank.TypeGV && right < len(asked) {
			if err := recordMistakes(ctx, tx, user, []NewMistake{{Kind: MistakeBank, Item: it.ID, Source: FromToeicPart,
				Detail: MistakeDetail{Prompt: it.Stem, Options: it.Options, Answer: it.Options[it.Answer], Explain: it.Explain}}}, now); err != nil {
				return err
			}
		}
		var count int
		if err := tx.QueryRow(ctx, `
			select count(*)::int, coalesce(sum(right_count), 0)::int, coalesce(sum(asked), 0)::int
			from toeic_practice_checks where practice_id = $1`, id).Scan(&count, &out.SetRight, &out.SetAsked); err != nil {
			return err
		}
		if count < len(ids) {
			return nil
		}
		out.Done = true
		if _, err := tx.Exec(ctx, `update toeic_practice set finished_at = $2 where id = $1`, id, now); err != nil {
			return err
		}
		_, start, end := VietnamDay(now)
		return tx.QueryRow(ctx, `
			select not exists (select 1 from learning_events
			  where user_id = $1 and kind = $2 and at >= $3 and at < $4)`,
			user, ActToeicPart, start, end).Scan(&out.First)
	})
	return out, err
}

// ToeicPracticeKey is every answer of a set, by question id: for the
// end-to-end tests only.
func (s *Store) ToeicPracticeKey(ctx context.Context, user uuid.UUID, id int64) (map[string]int, error) {
	var ids []string
	err := s.pool.QueryRow(ctx, `select item_ids from toeic_practice where id = $1 and user_id = $2`, id, user).Scan(&ids)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	items, err := loadPracticeItems(ctx, s.pool, ids)
	if err != nil {
		return nil, err
	}
	key := map[string]int{}
	for _, it := range items {
		for _, q := range bank.AskedOf(it) {
			key[q.ID] = q.Answer
		}
	}
	return key, nil
}

package store

import (
	"context"
	"encoding/json"
	"math/rand/v2"
	"strings"

	"github.com/shadowline/server/internal/bank"
)

// The bank's grammar and vocabulary questions, asked in the path: a lesson's,
// a stage exam's and the placement test's. These quizzes are marked in the
// browser, as the rest of the path is, so the answer comes along.

// PathBank is a bank question as the path asks it: the stem with its gap,
// four options, the right one as it reads, and why.
type PathBank struct {
	ID      string   `json:"id"`
	Tag     string   `json:"tag"`
	Stem    string   `json:"stem"`
	Options []string `json:"options"`
	Answer  string   `json:"answer"`
	Explain string   `json:"explain"`
}

// How many bank questions each path quiz asks.
const (
	lessonBank    = 2
	examBank      = 8
	placementBank = 2
)

// BankLevel is the bank's level for a path stage's: none before A1, and B2
// past it.
func BankLevel(stage string) string {
	switch stage {
	case "A1", "A2", "B1", "B2":
		return stage
	case "B2+":
		return "B2"
	}
	return ""
}

// BankPickQuery is what to draw: N questions of a level, from the tags first
// (then any of the level), never one of Exclude.
type BankPickQuery struct {
	Level   string
	Tags    []string
	N       int
	Exclude []string
}

type bankPicked struct {
	PathBank
	inTest bool
	tagged bool
}

// BankPick draws grammar and vocabulary questions from the bank, at random.
// Questions on the asked tags come first, and among those, ones no full test
// uses, so the tests stay fresh; the level's other questions fill in when the
// tags run short.
func (s *Store) BankPick(ctx context.Context, q BankPickQuery) ([]PathBank, error) {
	out := []PathBank{}
	if q.Level == "" || q.N <= 0 {
		return out, nil
	}
	inTest := map[string]bool{}
	rows, err := s.pool.Query(ctx, `select sections from bank_tests where level = $1`, q.Level)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var raw []byte
		if err := rows.Scan(&raw); err != nil {
			rows.Close()
			return nil, err
		}
		var t bank.Test
		if err := json.Unmarshal(raw, &t); err != nil {
			rows.Close()
			return nil, err
		}
		for _, id := range t.ItemIDs() {
			inTest[id] = true
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	tags := map[string]bool{}
	for _, t := range q.Tags {
		tags[t] = true
	}
	exclude := map[string]bool{}
	for _, id := range q.Exclude {
		exclude[id] = true
	}
	rows, err = s.pool.Query(ctx, `select content from bank_items where level = $1 and type = $2`, q.Level, bank.TypeGV)
	if err != nil {
		return nil, err
	}
	var pool []bankPicked
	for rows.Next() {
		var raw []byte
		if err := rows.Scan(&raw); err != nil {
			rows.Close()
			return nil, err
		}
		var it bank.Item
		if err := json.Unmarshal(raw, &it); err != nil {
			rows.Close()
			return nil, err
		}
		if exclude[it.ID] || it.Answer < 0 || it.Answer >= len(it.Options) {
			continue
		}
		pool = append(pool, bankPicked{
			PathBank: PathBank{ID: it.ID, Tag: it.Tag, Stem: it.Stem, Options: it.Options, Answer: it.Options[it.Answer], Explain: it.Explain},
			inTest:   inTest[it.ID],
			tagged:   tags[it.Tag],
		})
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	rand.Shuffle(len(pool), func(a, b int) { pool[a], pool[b] = pool[b], pool[a] })
	// Tagged before untagged; within each, free of the tests before in one.
	rank := func(p bankPicked) int {
		r := 0
		if !p.tagged {
			r += 2
		}
		if p.inTest {
			r++
		}
		return r
	}
	for want := 0; want < 4 && len(out) < q.N; want++ {
		for _, p := range pool {
			if rank(p) == want && len(out) < q.N {
				out = append(out, p.PathBank)
			}
		}
	}
	return out, nil
}

// bankMistakes are the bank questions a quiz got wrong, of the level only
// when one is given: anything else is not a question it could have asked.
func bankMistakes(ctx context.Context, q bankQuerier, wrong []WrongAnswer, level, source string) ([]NewMistake, error) {
	var ids []string
	for _, w := range wrong {
		if w.Kind == MistakeBank {
			ids = append(ids, strings.TrimSpace(w.Item))
		}
	}
	out := []NewMistake{}
	if len(ids) == 0 {
		return out, nil
	}
	rows, err := q.Query(ctx, `select content from bank_items where id = any($1) and ($2 = '' or level = $2) and type = $3`,
		ids, level, bank.TypeGV)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var raw []byte
		if err := rows.Scan(&raw); err != nil {
			return nil, err
		}
		var it bank.Item
		if err := json.Unmarshal(raw, &it); err != nil {
			return nil, err
		}
		if it.Answer < 0 || it.Answer >= len(it.Options) {
			continue
		}
		out = append(out, NewMistake{Kind: MistakeBank, Item: it.ID, Source: source, Detail: MistakeDetail{
			Prompt: it.Stem, Options: it.Options, Answer: it.Options[it.Answer], Explain: it.Explain,
		}})
	}
	return out, rows.Err()
}

// pathBankMistakes are a path quiz's: of the stage's level, none before A1.
func (s *Store) pathBankMistakes(ctx context.Context, wrong []WrongAnswer, stageLevel, source string) ([]NewMistake, error) {
	level := BankLevel(stageLevel)
	if level == "" {
		return []NewMistake{}, nil
	}
	return bankMistakes(ctx, s.pool, wrong, level, source)
}

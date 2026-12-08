package store

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// WordbankLevels are the word bank's levels, easiest first.
var WordbankLevels = []string{"A1", "A2", "B1", "B2"}

// A WordbankEntry is one word of the standard word bank, with its IPA from
// glosses when there is one.
type WordbankEntry struct {
	Word      string `json:"word"`
	POS       string `json:"pos"`
	Level     string `json:"level"`
	Topic     string `json:"topic"`
	Rank      int    `json:"rank"`
	MeaningVi string `json:"meaningVi"`
	Example   string `json:"example"`
	ExampleVi string `json:"exampleVi"`
	IPA       string `json:"ipa"`
	// ClipID is the clip that reads the example aloud, once the worker has
	// made it; null until then. Filled in for a learner's words of the day.
	ClipID *uuid.UUID `json:"clipId"`
}

// WordbankSummary counts the word bank by level and by topic.
type WordbankSummary struct {
	Total  int            `json:"total"`
	Levels map[string]int `json:"levels"`
	Topics map[string]int `json:"topics"`
}

// WordbankCount is how many words there are at each level and in each topic.
func (s *Store) WordbankCount(ctx context.Context) (WordbankSummary, error) {
	out := WordbankSummary{Levels: map[string]int{}, Topics: map[string]int{}}
	for _, l := range WordbankLevels {
		out.Levels[l] = 0
	}
	rows, err := s.pool.Query(ctx, `select level, topic, count(*) from wordbank group by level, topic`)
	if err != nil {
		return out, err
	}
	defer rows.Close()
	for rows.Next() {
		var level, topic string
		var n int
		if err := rows.Scan(&level, &topic, &n); err != nil {
			return out, err
		}
		out.Total += n
		out.Levels[level] += n
		out.Topics[topic] += n
	}
	return out, rows.Err()
}

// WordbankWords is up to limit words of a level, most common first; topic ""
// is every topic.
func (s *Store) WordbankWords(ctx context.Context, level, topic string, limit int) ([]WordbankEntry, error) {
	rows, err := s.pool.Query(ctx, `
		select w.word, w.pos, w.level, w.topic, w.rank, w.meaning_vi, w.example, w.example_vi, coalesce(g.ipa, '')
		from wordbank w left join glosses g on g.word = w.word
		where w.level = $1 and ($2 = '' or w.topic = $2)
		order by w.rank, w.word limit $3`, level, topic, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (WordbankEntry, error) {
		var e WordbankEntry
		err := r.Scan(&e.Word, &e.POS, &e.Level, &e.Topic, &e.Rank, &e.MeaningVi, &e.Example, &e.ExampleVi, &e.IPA)
		return e, err
	})
}

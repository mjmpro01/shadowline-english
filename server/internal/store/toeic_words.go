package store

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shadowline/server/internal/db"
)

// "Từ vựng TOEIC": the word bank's business words in twelve topics, learnt ten
// at a time like the day's new words, then reviewed with the notebook's cards.

// ActToeicWords is a TOEIC set finished: the day's first counts toward the goal.
const ActToeicWords = "toeic_words"

// FromToeic is a mistake made in a TOEIC set.
const FromToeic = "toeic"

// ToeicSetSize is how many new words one set teaches.
const ToeicSetSize = 10

// toeicKnownDays is how far up the review ladder a word must be to count as
// known: a month, or marked known by hand.
const toeicKnownDays = 30

// ErrToeicTopic is a topic that is not one of the list's.
var ErrToeicTopic = errors.New("no such TOEIC topic")

// ErrNotInTopic is a result for a word that is not in the topic.
var ErrNotInTopic = errors.New("that word is not in this topic")

// ToeicTopicCard is a topic and how far the learner has come with it.
type ToeicTopicCard struct {
	Topic string `json:"topic"`
	Total int    `json:"total"`
	// Started is how many of its words are in the learner's notebook.
	Started int `json:"started"`
	// Known is how many of those the learner knows.
	Known int `json:"known"`
	// Due is how many of those are due for review now.
	Due int `json:"due"`
}

// ToeicWord is a word of a topic with where the learner is with it: "new"
// (not in the notebook), "learning" or "known".
type ToeicWord struct {
	WordbankEntry
	Status string `json:"status"`
}

// ToeicTopicWords is a topic's words, and the next set to learn.
type ToeicTopicWords struct {
	ToeicTopicCard
	Words []ToeicWord `json:"words"`
	// Next is the next words to learn, in the list's order: the first new ones.
	Next []WordbankEntry `json:"next"`
	// Extras are other words of the topic, for wrong answers in the quiz.
	Extras []DailyExtra `json:"extras"`
	// FinishedToday is whether a set was finished today: points count once.
	FinishedToday bool `json:"finishedToday"`
}

func validToeicTopic(topic string) bool {
	for _, t := range db.ToeicTopics {
		if t == topic {
			return true
		}
	}
	return false
}

const toeicStatus = `
	case when v.word is null then 'new'
	     when v.status = 'known' or v.interval_days >= $2 then 'known'
	     else 'learning' end`

// ToeicTopics is every topic with the learner's progress, in the app's order.
func (s *Store) ToeicTopics(ctx context.Context, user uuid.UUID, now time.Time) ([]ToeicTopicCard, error) {
	rows, err := s.pool.Query(ctx, `
		select t.topic, count(*)::int, count(v.word)::int,
		       count(*) filter (where v.status = 'known' or v.interval_days >= $2)::int,
		       count(*) filter (where v.due_at <= $3)::int
		from toeic_words t
		left join vocab_words v on v.user_id = $1 and lower(v.word) = t.word
		group by t.topic`, user, toeicKnownDays, now)
	if err != nil {
		return nil, err
	}
	got, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (ToeicTopicCard, error) {
		var c ToeicTopicCard
		return c, r.Scan(&c.Topic, &c.Total, &c.Started, &c.Known, &c.Due)
	})
	if err != nil {
		return nil, err
	}
	by := map[string]ToeicTopicCard{}
	for _, c := range got {
		by[c.Topic] = c
	}
	out := make([]ToeicTopicCard, 0, len(db.ToeicTopics))
	for _, t := range db.ToeicTopics {
		if c, ok := by[t]; ok {
			out = append(out, c)
		}
	}
	return out, nil
}

// ToeicTopic is a topic's words with the learner's status, the next set of up
// to ToeicSetSize new words, and other words for the quiz.
func (s *Store) ToeicTopic(ctx context.Context, user uuid.UUID, topic string, now time.Time) (ToeicTopicWords, error) {
	out := ToeicTopicWords{Words: []ToeicWord{}, Next: []WordbankEntry{}, Extras: []DailyExtra{}}
	if !validToeicTopic(topic) {
		return out, ErrToeicTopic
	}
	out.Topic = topic
	rows, err := s.pool.Query(ctx, `
		select w.word, w.pos, w.level, w.topic, w.rank, w.meaning_vi, w.example, w.example_vi, coalesce(g.ipa, ''),
		       a.clip_id, `+toeicStatus+`, coalesce(v.due_at <= $3, false)
		from toeic_words t join wordbank w on w.word = t.word
		left join glosses g on g.word = w.word
		left join wordbank_audio a on a.word = w.word and a.example_hash = md5(w.example)
		left join vocab_words v on v.user_id = $1 and lower(v.word) = t.word
		where t.topic = $4
		order by t.position`, user, toeicKnownDays, now, topic)
	if err != nil {
		return out, err
	}
	var due []bool
	out.Words, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (ToeicWord, error) {
		var w ToeicWord
		var d bool
		err := r.Scan(&w.Word, &w.POS, &w.Level, &w.Topic, &w.Rank, &w.MeaningVi, &w.Example, &w.ExampleVi, &w.IPA,
			&w.ClipID, &w.Status, &d)
		due = append(due, d)
		return w, err
	})
	if err != nil {
		return out, err
	}
	next := map[string]bool{}
	for i, w := range out.Words {
		out.Total++
		if w.Status != "new" {
			out.Started++
		}
		if w.Status == "known" {
			out.Known++
		}
		if due[i] {
			out.Due++
		}
		if w.Status == "new" && len(out.Next) < ToeicSetSize {
			out.Next = append(out.Next, w.WordbankEntry)
			next[w.Word] = true
		}
	}
	for _, w := range out.Words {
		if !next[w.Word] {
			out.Extras = append(out.Extras, DailyExtra{Word: w.Word, MeaningVi: w.MeaningVi})
		}
	}
	_, start, end := VietnamDay(now)
	err = s.pool.QueryRow(ctx, `
		select exists (select 1 from learning_events where user_id = $1 and kind = $2 and at >= $3 and at < $4)`,
		user, ActToeicWords, start, end).Scan(&out.FinishedToday)
	return out, err
}

// FinishToeicWords puts a finished set's words into the notebook, as the day's
// new words do, with wrong ones in Ôn lỗi sai. First is true for the day's
// first set, the only one that counts toward the goal.
func (s *Store) FinishToeicWords(ctx context.Context, user uuid.UUID, topic string, results []DailyResult,
	now time.Time) (DailyFinish, error) {
	var out DailyFinish
	if !validToeicTopic(topic) {
		return out, ErrToeicTopic
	}
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		// One finish at a time per learner, so the day's first counts once.
		if _, _, _, err := lockGoal(ctx, tx, user); err != nil {
			return err
		}
		words := make([]string, len(results))
		for i, r := range results {
			words[i] = strings.ToLower(r.Word)
		}
		rows, err := tx.Query(ctx, `
			select w.word, w.meaning_vi, coalesce(g.ipa, '')
			from toeic_words t join wordbank w on w.word = t.word left join glosses g on g.word = w.word
			where t.topic = $1 and t.word = any($2)`, topic, words)
		if err != nil {
			return err
		}
		type entry struct{ meaning, ipa string }
		inTopic := map[string]entry{}
		for rows.Next() {
			var w string
			var e entry
			if err := rows.Scan(&w, &e.meaning, &e.ipa); err != nil {
				rows.Close()
				return err
			}
			inTopic[w] = e
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		for _, r := range results {
			if _, ok := inTopic[strings.ToLower(r.Word)]; !ok {
				return ErrNotInTopic
			}
		}
		for _, r := range results {
			e := inTopic[strings.ToLower(r.Word)]
			if err := addStudiedWord(ctx, tx, user, r, e.meaning, e.ipa, FromToeic, now); err != nil {
				return err
			}
			out.Added++
		}
		_, start, end := VietnamDay(now)
		return tx.QueryRow(ctx, `
			select not exists (select 1 from learning_events where user_id = $1 and kind = $2 and at >= $3 and at < $4)`,
			user, ActToeicWords, start, end).Scan(&out.First)
	})
	return out, err
}

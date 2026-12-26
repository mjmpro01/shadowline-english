package store

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shadowline/server/internal/bank"
)

// "Từ mới hôm nay": a few new words from the word bank each day.

// DailyPerDay are the numbers of words a learner can choose a day.
var DailyPerDay = []int{5, 10, 20}

// ErrBadDailyPrefs is a number of words or a level that is not offered.
var ErrBadDailyPrefs = errors.New("words a day is 5, 10 or 20, and the level A1 to B2")

// ErrNotFinished is the day's sentences written down before the day's words
// were learned.
var ErrNotFinished = errors.New("today's words are not learned yet")

// ErrNotToday is an answer about a word that was not one of today's.
var ErrNotToday = errors.New("that word is not one of today's")

// dailyExtras is how many other words come along for the quiz's wrong answers.
const dailyExtras = 8

// DailyPrefs is how many words a learner takes a day, and from which level.
type DailyPrefs struct {
	PerDay int    `json:"perDay"`
	Level  string `json:"level"`
	// Chosen is false until the learner has said; the app asks first.
	Chosen bool `json:"chosen"`
}

// DailyExtra is a word that is not today's, for a wrong answer in the quiz.
type DailyExtra struct {
	Word      string `json:"word"`
	MeaningVi string `json:"meaningVi"`
}

// DailyWordsDay is a learner's words for one day.
type DailyWordsDay struct {
	Day string `json:"day"`
	DailyPrefs
	Finished bool            `json:"finished"`
	Words    []WordbankEntry `json:"words"`
	Extras   []DailyExtra    `json:"extras"`
	// Left is how many words of the bank this learner has not been given.
	Left int `json:"left"`
	// Bank is a vocabulary question from the question bank whose answer is
	// one of today's words, when there is one.
	Bank []PathBank `json:"bank"`
}

// DailyResult is how one of the day's words went.
type DailyResult struct {
	Word string `json:"word"`
	// Known is the learner saying they knew it already: it skipped the quiz.
	Known bool `json:"known"`
	Right bool `json:"right"`
}

// DailyFinish is what finishing the day did.
type DailyFinish struct {
	Added int `json:"added"`
	// First is false when the day was finished before: nothing is counted twice.
	First bool `json:"first"`
}

func validDaily(perDay int, level string) bool {
	return slices.Contains(DailyPerDay, perDay) && slices.Contains(WordbankLevels, level)
}

// lockDailyPrefs reads a learner's prefs with the row locked, creating it
// with the defaults the first time, so two requests at once draw once.
func lockDailyPrefs(ctx context.Context, tx pgx.Tx, user uuid.UUID) (DailyPrefs, error) {
	if _, err := tx.Exec(ctx, `insert into daily_word_prefs (user_id) values ($1) on conflict do nothing`, user); err != nil {
		return DailyPrefs{}, err
	}
	var p DailyPrefs
	err := tx.QueryRow(ctx, `select per_day, level, chosen from daily_word_prefs where user_id = $1 for update`, user).
		Scan(&p.PerDay, &p.Level, &p.Chosen)
	return p, err
}

// SetDailyPrefs records how many words a day and from which level. Today's
// words stay as they are; the choice applies from the next day's.
func (s *Store) SetDailyPrefs(ctx context.Context, user uuid.UUID, perDay int, level string) (DailyPrefs, error) {
	level = strings.ToUpper(strings.TrimSpace(level))
	if !validDaily(perDay, level) {
		return DailyPrefs{}, ErrBadDailyPrefs
	}
	_, err := s.pool.Exec(ctx, `
		insert into daily_word_prefs (user_id, per_day, level, chosen, updated_at) values ($1, $2, $3, true, now())
		on conflict (user_id) do update set per_day = $2, level = $3, chosen = true, updated_at = now()`,
		user, perDay, level)
	return DailyPrefs{PerDay: perDay, Level: level, Chosen: true}, err
}

// DailyWords is the learner's words for today, drawn the first time they are
// asked for: the most common words of their level and above that they have
// neither been given before nor collected themselves.
func (s *Store) DailyWords(ctx context.Context, user uuid.UUID, now time.Time) (DailyWordsDay, error) {
	day, _, _ := VietnamDay(now)
	out := DailyWordsDay{Day: day, Words: []WordbankEntry{}, Extras: []DailyExtra{}, Bank: []PathBank{}}
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		prefs, err := lockDailyPrefs(ctx, tx, user)
		if err != nil {
			return err
		}
		out.DailyPrefs = prefs
		var drawn bool
		if err := tx.QueryRow(ctx, `select exists (select 1 from daily_words where user_id = $1 and day = $2)`,
			user, day).Scan(&drawn); err != nil {
			return err
		}
		if !drawn && prefs.Chosen {
			if _, err := tx.Exec(ctx, `
				insert into daily_words (user_id, day, position, word)
				select $1, $2, row_number() over (order by w.level, w.rank, w.word), w.word
				from wordbank w
				where w.level >= $3
				  and not exists (select 1 from daily_words d where d.user_id = $1 and d.word = w.word)
				  and not exists (select 1 from vocab_words v where v.user_id = $1 and lower(v.word) = w.word)
				order by w.level, w.rank, w.word
				limit $4`, user, day, prefs.Level, prefs.PerDay); err != nil {
				return err
			}
		}
		rows, err := tx.Query(ctx, `
			select w.word, w.pos, w.level, w.topic, w.rank, w.meaning_vi, w.example, w.example_vi, coalesce(g.ipa, ''),
			       a.clip_id
			from daily_words d join wordbank w on w.word = d.word left join glosses g on g.word = w.word
			left join wordbank_audio a on a.word = w.word and a.example_hash = md5(w.example)
			where d.user_id = $1 and d.day = $2 order by d.position`, user, day)
		if err != nil {
			return err
		}
		out.Words, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (WordbankEntry, error) {
			var e WordbankEntry
			err := r.Scan(&e.Word, &e.POS, &e.Level, &e.Topic, &e.Rank, &e.MeaningVi, &e.Example, &e.ExampleVi, &e.IPA,
				&e.ClipID)
			return e, err
		})
		if err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `select exists (select 1 from daily_word_days where user_id = $1 and day = $2)`,
			user, day).Scan(&out.Finished); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, `
			select count(*)::int from wordbank w
			where not exists (select 1 from daily_words d where d.user_id = $1 and d.word = w.word)
			  and not exists (select 1 from vocab_words v where v.user_id = $1 and lower(v.word) = w.word)`,
			user).Scan(&out.Left); err != nil {
			return err
		}
		if len(out.Words) == 0 {
			return nil
		}
		// Other words near today's in the bank, so a wrong answer in the quiz
		// is not always one of the words just learned.
		rows, err = tx.Query(ctx, `
			select w.word, w.meaning_vi from wordbank w
			where w.level = $1 and w.word <> all($2)
			order by abs(w.rank - $3), w.word limit $4`,
			out.Words[0].Level, wordsOf(out.Words), out.Words[0].Rank, dailyExtras)
		if err != nil {
			return err
		}
		out.Extras, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (DailyExtra, error) {
			var e DailyExtra
			return e, r.Scan(&e.Word, &e.MeaningVi)
		})
		if err != nil {
			return err
		}
		out.Bank, err = dailyWordsBank(ctx, tx, wordsOf(out.Words))
		return err
	})
	return out, err
}

// dailyWordsBank is a vocabulary question of the bank whose answer is one of
// the words, drawn at random; none when no question has one.
func dailyWordsBank(ctx context.Context, tx pgx.Tx, words []string) ([]PathBank, error) {
	out := []PathBank{}
	var raw []byte
	err := tx.QueryRow(ctx, `
		select content from bank_items
		where type = $1 and skill = 'vocab' and level in ('A1', 'A2', 'B1', 'B2')
		  and lower(content->'options'->>((content->>'answer')::int)) = any($2)
		order by random() limit 1`, bank.TypeGV, words).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, nil
	}
	if err != nil {
		return nil, err
	}
	var it bank.Item
	if err := json.Unmarshal(raw, &it); err != nil {
		return nil, err
	}
	if it.Answer < 0 || it.Answer >= len(it.Options) {
		return out, nil
	}
	return append(out, PathBank{ID: it.ID, Tag: it.Tag, Stem: it.Stem, Options: it.Options, Answer: it.Options[it.Answer], Explain: it.Explain}), nil
}

func wordsOf(entries []WordbankEntry) []string {
	out := make([]string, len(entries))
	for i, e := range entries {
		out[i] = e.Word
	}
	return out
}

// FinishDailyWords puts today's words in the learner's vocabulary, scheduled
// by how the quiz went: a word they knew already is retired, one answered
// right comes back tomorrow, one answered wrong is due now. Finishing again
// changes the schedule but counts nothing twice.
func (s *Store) FinishDailyWords(ctx context.Context, user uuid.UUID, results []DailyResult, now time.Time) (DailyFinish, error) {
	day, _, _ := VietnamDay(now)
	var out DailyFinish
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := lockDailyPrefs(ctx, tx, user); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `
			select w.word, w.meaning_vi, coalesce(g.ipa, '')
			from daily_words d join wordbank w on w.word = d.word left join glosses g on g.word = w.word
			where d.user_id = $1 and d.day = $2`, user, day)
		if err != nil {
			return err
		}
		type entry struct{ meaning, ipa string }
		today := map[string]entry{}
		for rows.Next() {
			var w string
			var e entry
			if err := rows.Scan(&w, &e.meaning, &e.ipa); err != nil {
				rows.Close()
				return err
			}
			today[w] = e
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		for _, r := range results {
			e, ok := today[strings.ToLower(r.Word)]
			if !ok {
				return ErrNotToday
			}
			if err := addStudiedWord(ctx, tx, user, r, e.meaning, e.ipa, FromDaily, now); err != nil {
				return err
			}
			out.Added++
		}
		tag, err := tx.Exec(ctx, `insert into daily_word_days (user_id, day, finished_at) values ($1, $2, $3)
			on conflict do nothing`, user, day, now)
		if err != nil {
			return err
		}
		out.First = tag.RowsAffected() == 1
		return nil
	})
	return out, err
}

// FinishDailyDictation notes that the learner wrote the day's example
// sentences down from hearing them. First is true the first time today, which
// is the only time it counts.
func (s *Store) FinishDailyDictation(ctx context.Context, user uuid.UUID, missed []string, now time.Time) (first bool, err error) {
	day, _, _ := VietnamDay(now)
	tag, err := s.pool.Exec(ctx, `update daily_word_days set dictated_at = $3
		where user_id = $1 and day = $2 and dictated_at is null`, user, day, now)
	if err != nil {
		return false, err
	}
	if tag.RowsAffected() == 1 {
		return true, s.RecordMistakes(ctx, user, spellMistakes(missed, nil), now)
	}
	var finished bool
	if err := s.pool.QueryRow(ctx, `select exists (select 1 from daily_word_days where user_id = $1 and day = $2)`,
		user, day).Scan(&finished); err != nil {
		return false, err
	}
	if !finished {
		return false, ErrNotFinished
	}
	return false, s.RecordMistakes(ctx, user, spellMistakes(missed, nil), now)
}

// dailyToday is how many words today holds, or would on being opened, and
// whether they are done: for the Today card, which must not draw them.
func (s *Store) dailyToday(ctx context.Context, user uuid.UUID, day string) (TodayDailyWords, error) {
	var out TodayDailyWords
	err := s.pool.QueryRow(ctx, `
		select (select count(*)::int from daily_words where user_id = $1 and day = $2),
		       coalesce((select per_day from daily_word_prefs where user_id = $1), 10),
		       exists (select 1 from daily_word_days where user_id = $1 and day = $2)`, user, day).
		Scan(&out.Count, &out.PerDay, &out.Finished)
	if out.Count == 0 {
		out.Count = out.PerDay
	}
	return out, err
}

// TodayDailyWords is the day's new words, as the Today card shows them.
type TodayDailyWords struct {
	Count    int  `json:"count"`
	PerDay   int  `json:"-"`
	Finished bool `json:"finished"`
}

// RecordDailyBankMistakes keeps the day's bank questions answered wrong, for
// the review: only the bank's grammar and vocabulary questions.
func (s *Store) RecordDailyBankMistakes(ctx context.Context, user uuid.UUID, wrong []WrongAnswer, now time.Time) error {
	missed, err := bankMistakes(ctx, s.pool, wrong, "", FromDaily)
	if err != nil {
		return err
	}
	return s.RecordMistakes(ctx, user, missed, now)
}

// addStudiedWord puts a word of the word bank the learner has just studied
// into their notebook, with its Vietnamese meaning: known words retire, words
// answered right come back tomorrow, and words answered wrong are due now and
// go to Ôn lỗi sai, as made in source.
func addStudiedWord(ctx context.Context, tx pgx.Tx, user uuid.UUID, r DailyResult, meaning, ipa, source string,
	now time.Time) error {
	status, next := "new", Forgotten(now)
	switch {
	case r.Known:
		status, next = "known", Retired(now)
	case r.Right:
		next = Recalled(0, now)
	}
	word := strings.ToLower(r.Word)
	if _, err := tx.Exec(ctx, `
		insert into vocab_words (user_id, word, ipa, meaning, status, interval_days, due_at, source)
		values ($1, $2, $3, $4, $5, $6, $7, 'wordbank')
		on conflict (user_id, word) do update set
		  meaning = excluded.meaning, status = excluded.status, source = 'wordbank',
		  interval_days = excluded.interval_days, due_at = excluded.due_at`,
		user, word, ipa, meaning, status, next.IntervalDays, next.DueAt); err != nil {
		return err
	}
	if r.Known || r.Right {
		return nil
	}
	m, err := wordMistake(ctx, tx, word, source, MistakeDetail{MeaningVi: meaning, IPA: ipa})
	if err != nil {
		return err
	}
	return recordMistakes(ctx, tx, user, []NewMistake{m}, now)
}

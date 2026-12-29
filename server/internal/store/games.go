package store

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Trò chơi: one-minute games on the word bank. "catch" is a word heard and
// caught as it falls, "build" a sentence put in order, "match" words paired
// with their meanings.

// ActGame is a game played: each game's first good play of a day counts toward
// the goal.
const ActGame = "game"

// FromGame is a mistake made in a game.
const FromGame = "game"

const (
	GameCatch = "catch"
	GameBuild = "build"
	GameMatch = "match"
)

// Games is every game with how many words a round of it brings: more than its
// minute has time for.
var Games = map[string]int{GameCatch: 40, GameBuild: 14, GameMatch: 40}

// gameRight is how many right answers make a play that counts.
const gameRight = 5

// gameMistakes is how many of a round's words can be ones to go over.
const gameMistakes = 6

var (
	// ErrNoGame is a game or a level there is not.
	ErrNoGame = errors.New("no such game, or no such level")
	// ErrGameSheet is a result no round could give.
	ErrGameSheet = errors.New("a result answers each word of a round once")
)

// GameBest is a learner's best at one level of a game.
type GameBest struct {
	Game  string `json:"game"`
	Level string `json:"level"`
	Score int    `json:"score"`
	Plays int    `json:"plays"`
}

// GamesState is what the games' page shows.
type GamesState struct {
	// Level is the learner's level for new words, to start from.
	Level string     `json:"level"`
	Best  []GameBest `json:"best"`
	// Paid is the games that have given their coins today.
	Paid []string `json:"paid"`
	// Coins is what each gives.
	Coins int `json:"coins"`
}

// GamesState is a learner's records.
func (s *Store) GamesState(ctx context.Context, user uuid.UUID, now time.Time) (GamesState, error) {
	out := GamesState{Level: "A1", Best: []GameBest{}, Paid: []string{}, Coins: activityPoints[ActGame]}
	err := s.pool.QueryRow(ctx, `select level from daily_word_prefs where user_id = $1 and chosen`, user).Scan(&out.Level)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return out, err
	}
	rows, err := s.pool.Query(ctx, `
		select game, level, max(score)::int, count(*)::int from game_plays
		where user_id = $1 group by game, level order by game, level`, user)
	if err != nil {
		return out, err
	}
	best, err := pgx.CollectRows(rows, pgx.RowToStructByPos[GameBest])
	if err != nil {
		return out, err
	}
	out.Best = append(out.Best, best...)
	_, start, end := VietnamDay(now)
	rows, err = s.pool.Query(ctx, `
		select distinct game from game_plays
		where user_id = $1 and right_n >= $2 and at >= $3 and at < $4 order by game`, user, gameRight, start, end)
	if err != nil {
		return out, err
	}
	paid, err := pgx.CollectRows(rows, pgx.RowTo[string])
	out.Paid = append(out.Paid, paid...)
	return out, err
}

func validGame(game, level string) bool {
	return Games[game] > 0 && slices.Contains(WordbankLevels, level)
}

// GameRound is the words of one round: a few the learner has been getting
// wrong, the rest drawn from the level. A sentence to build is short enough
// to be put in order in seconds.
func (s *Store) GameRound(ctx context.Context, user uuid.UUID, game, level string) ([]WordbankEntry, error) {
	if !validGame(game, level) {
		return nil, ErrNoGame
	}
	rows, err := s.pool.Query(ctx, `
		with fits as (
			select w.*, m.id is not null as missed
			from wordbank w
			left join mistakes m on m.user_id = $1 and m.resolved_at is null
			  and ((m.kind = 'meaning' and $2 <> 'build' and m.item = w.word) or (m.kind = 'line' and $2 = 'build' and m.item = w.example))
			where (w.level = $3 or m.id is not null)
			  and ($2 <> 'build' or array_length(regexp_split_to_array(trim(w.example), '\s+'), 1) between 4 and 9)
		), ranked as (
			select *, row_number() over (partition by missed order by random()) as n from fits
		), drawn as (
			select * from ranked where not missed or n <= $4
			order by missed desc, n limit $5
		)
		select w.word, w.pos, w.level, w.topic, w.rank, w.meaning_vi, w.example, w.example_vi, coalesce(g.ipa, ''), a.clip_id
		from drawn w left join glosses g on g.word = w.word
		left join wordbank_audio a on a.word = w.word and a.example_hash = md5(w.example)
		order by random()`, user, game, level, gameMistakes, Games[game])
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (WordbankEntry, error) {
		var e WordbankEntry
		err := r.Scan(&e.Word, &e.POS, &e.Level, &e.Topic, &e.Rank, &e.MeaningVi, &e.Example, &e.ExampleVi, &e.IPA, &e.ClipID)
		return e, err
	})
}

// GameAnswer is how one word of a round went.
type GameAnswer struct {
	Word  string `json:"word"`
	Right bool   `json:"right"`
}

// GamePlay is a finished game, its answers in the order they were given.
type GamePlay struct {
	Key     uuid.UUID    `json:"key"`
	Level   string       `json:"level"`
	Answers []GameAnswer `json:"answers"`
}

// GameResult is what a play came to.
type GameResult struct {
	Score int `json:"score"`
	Best  int `json:"best"`
	// Record is a best beaten: not a first play's.
	Record bool `json:"record"`
	// Coins is what the play earned: the game's first good one today.
	Coins int `json:"coins"`
}

// ScoreGame is a play's points and its longest run of right answers: ten a
// right answer, doubled from the fourth in a row, three times from the
// seventh, and so on up to five. app/src/lib/games.ts counts the same.
func ScoreGame(answers []GameAnswer) (score, streak int) {
	run := 0
	for _, a := range answers {
		if !a.Right {
			run = 0
			continue
		}
		score += 10 * (1 + min(run/3, 4))
		run++
		streak = max(streak, run)
	}
	return score, streak
}

// FinishGame scores a play, keeps it, and remembers what it got wrong.
func (s *Store) FinishGame(ctx context.Context, user uuid.UUID, game string, play GamePlay, now time.Time) (GameResult, error) {
	var out GameResult
	if !validGame(game, play.Level) {
		return out, ErrNoGame
	}
	if play.Key == uuid.Nil || len(play.Answers) > Games[game] {
		return out, ErrGameSheet
	}
	words := make([]string, 0, len(play.Answers))
	right := 0
	for _, a := range play.Answers {
		if slices.Contains(words, a.Word) {
			return out, ErrGameSheet
		}
		words = append(words, a.Word)
		if a.Right {
			right++
		}
	}
	score, streak := ScoreGame(play.Answers)
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		// One of a learner's plays at a time, so a day pays once.
		if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtext('game' || $1::text))`, user); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `
			select w.word, w.meaning_vi, w.example, w.example_vi, coalesce(g.ipa, '')
			from wordbank w left join glosses g on g.word = w.word where w.word = any($1)`, words)
		if err != nil {
			return err
		}
		known := map[string]WordbankEntry{}
		if _, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (struct{}, error) {
			var e WordbankEntry
			err := r.Scan(&e.Word, &e.MeaningVi, &e.Example, &e.ExampleVi, &e.IPA)
			known[e.Word] = e
			return struct{}{}, err
		}); err != nil {
			return err
		}
		if len(known) != len(words) {
			return ErrGameSheet
		}

		_, start, end := VietnamDay(now)
		var plays int
		var paid bool
		if err := tx.QueryRow(ctx, `
			select count(*)::int, coalesce(max(score), 0)::int,
			       (select exists (select 1 from game_plays where user_id = $1 and game = $2 and right_n >= $4 and at >= $5 and at < $6))
			from game_plays where user_id = $1 and game = $2 and level = $3`,
			user, game, play.Level, gameRight, start, end).Scan(&plays, &out.Best, &paid); err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `
			insert into game_plays (user_id, play_key, game, level, score, right_n, wrong_n, streak, at)
			values ($1, $2, $3, $4, $5, $6, $7, $8, $9) on conflict (user_id, play_key) do nothing`,
			user, play.Key, game, play.Level, score, right, len(words)-right, streak, now)
		if err != nil {
			return err
		}
		out.Score = score
		if tag.RowsAffected() == 0 {
			// Sent again: kept already.
			return nil
		}
		out.Record = plays > 0 && score > out.Best
		out.Best = max(out.Best, score)
		if right >= gameRight && !paid {
			out.Coins = activityPoints[ActGame]
		}
		var wrong []NewMistake
		for _, a := range play.Answers {
			if a.Right {
				continue
			}
			e := known[a.Word]
			m := NewMistake{Kind: MistakeMeaning, Item: e.Word, Source: FromGame,
				Detail: MistakeDetail{MeaningVi: e.MeaningVi, IPA: e.IPA, Example: e.Example, ExampleVi: e.ExampleVi}}
			if game == GameBuild {
				m = NewMistake{Kind: MistakeLine, Item: e.Example, Source: FromGame, Detail: MistakeDetail{Vi: e.ExampleVi}}
			}
			wrong = append(wrong, m)
		}
		return recordMistakes(ctx, tx, user, wrong, now)
	})
	return out, err
}

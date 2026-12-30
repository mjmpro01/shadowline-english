package store

import (
	"context"
	"errors"
	"fmt"
	"math/rand"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shadowline/server/internal/cafe"
	"github.com/shadowline/server/internal/ear"
	"github.com/shadowline/server/internal/hunt"
)

// Trò chơi: one-minute games on the word bank. "catch" is a word heard and
// caught as it falls, "build" a sentence put in order, "match" words paired
// with their meanings. "hunt" is the odd one: sentences of its own, each with a
// wrong word to find (package hunt). "cafe" is orders to listen to and
// make up (package cafe), and "ear" words told from ones that sound much the
// same (package ear).

// ActGame is a game played: each game's first good play of a day counts toward
// the goal.
const ActGame = "game"

// FromGame is a mistake made in a game.
const FromGame = "game"

const (
	GameCatch = "catch"
	GameBuild = "build"
	GameMatch = "match"
	GameHunt  = "hunt"
	GameCafe  = "cafe"
	GameEar   = "ear"
)

// Games is every game with how many words a round of it brings: more than its
// minute has time for.
var Games = map[string]int{GameCatch: 40, GameBuild: 14, GameMatch: 40, GameHunt: 20, GameCafe: 16, GameEar: 40}

// gamePace is the least time an answer takes in each game, most of it the
// answer being shown before the next one.
var gamePace = map[string]time.Duration{
	GameCatch: time.Second,
	GameBuild: 2 * time.Second,
	GameMatch: 400 * time.Millisecond,
	GameHunt:  2 * time.Second,
	GameCafe:  3 * time.Second,
	GameEar:   time.Second,
}

// GameWeight is what a score is worth on the week's board at each level, in
// hundredths, so that an easy level is not the way to the top.
var GameWeight = map[string]int{"A1": 100, "A2": 120, "B1": 150, "B2": 200}

// gameRight is how many right answers make a play that counts.
const gameRight = 5

// gameMistakes is how many of a round's words can be ones to go over.
const gameMistakes = 6

var (
	// ErrNoGame is a game or a level there is not.
	ErrNoGame = errors.New("no such game, or no such level")
	// ErrGameSheet is a result no round could give.
	ErrGameSheet = errors.New("a result answers the words of a round once each, in the time a person takes")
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

// GameRound is one round given out: its result is sent back under its id.
type GameRound struct {
	ID    uuid.UUID       `json:"id"`
	Words []WordbankEntry `json:"words"`
	// Lines is a hunt's sentences, in place of words.
	Lines []hunt.Line `json:"lines,omitempty"`
	// Orders is the café's, and Menu the lines of its ticket.
	Orders []cafe.Order `json:"orders,omitempty"`
	Menu   []cafe.Field `json:"menu,omitempty"`
	// Sounds is the words to tell apart by ear.
	Sounds []ear.Question `json:"sounds,omitempty"`
}

// GameRound draws the words of one round: a few the learner has been getting
// wrong, the rest drawn from the level. A sentence to build is short enough
// to be put in order in seconds.
func (s *Store) GameRound(ctx context.Context, user uuid.UUID, game, level string, now time.Time) (GameRound, error) {
	out := GameRound{}
	if !validGame(game, level) {
		return out, ErrNoGame
	}
	if game == GameHunt {
		return s.huntRound(ctx, user, level, now)
	}
	if game == GameCafe {
		return s.cafeRound(ctx, user, level, now)
	}
	if game == GameEar {
		return s.earRound(ctx, user, level, now)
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
		return out, err
	}
	out.Words, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (WordbankEntry, error) {
		var e WordbankEntry
		err := r.Scan(&e.Word, &e.POS, &e.Level, &e.Topic, &e.Rank, &e.MeaningVi, &e.Example, &e.ExampleVi, &e.IPA, &e.ClipID)
		return e, err
	})
	if err != nil {
		return out, err
	}
	out.ID, err = s.keepRound(ctx, user, game, level, wordsOf(out.Words), now)
	return out, err
}

// huntRound draws the sentences of a hunt: a few the learner has been getting
// wrong, at any level, the rest from the level.
func (s *Store) huntRound(ctx context.Context, user uuid.UUID, level string, now time.Time) (GameRound, error) {
	out := GameRound{Words: []WordbankEntry{}}
	missed, err := s.missedItems(ctx, user, huntItem)
	if err != nil {
		return out, err
	}
	var ids []string
	for _, id := range missed {
		if hunt.Lines[id].ID != "" {
			ids = append(ids, id)
		}
	}
	all := hunt.ByLevel[level]
	for _, i := range rand.Perm(len(all)) {
		if len(ids) < Games[GameHunt] && !slices.Contains(ids, all[i]) {
			ids = append(ids, all[i])
		}
	}
	rand.Shuffle(len(ids), func(a, b int) { ids[a], ids[b] = ids[b], ids[a] })
	for _, id := range ids {
		out.Lines = append(out.Lines, hunt.Lines[id])
	}
	out.ID, err = s.keepRound(ctx, user, GameHunt, level, ids, now)
	return out, err
}

// cafeRound makes up the orders of a round at the café.
func (s *Store) cafeRound(ctx context.Context, user uuid.UUID, level string, now time.Time) (GameRound, error) {
	out := GameRound{Words: []WordbankEntry{}, Menu: cafe.Menu[level],
		Orders: cafe.Round(level, Games[GameCafe], rand.New(rand.NewSource(rand.Int63())))}
	ids := make([]string, 0, len(out.Orders))
	for _, o := range out.Orders {
		ids = append(ids, o.ID)
	}
	var err error
	out.ID, err = s.keepRound(ctx, user, GameCafe, level, ids, now)
	return out, err
}

// earRound draws the words of a round of Tai thính, a few that were heard wrong
// before among them.
func (s *Store) earRound(ctx context.Context, user uuid.UUID, level string, now time.Time) (GameRound, error) {
	out := GameRound{Words: []WordbankEntry{}}
	missed, err := s.missedItems(ctx, user, earItem)
	if err != nil {
		return out, err
	}
	missed = slices.DeleteFunc(missed, func(id string) bool {
		_, ok := ear.Find(id)
		return !ok
	})
	out.Sounds = ear.Round(level, Games[GameEar], missed, rand.New(rand.NewSource(rand.Int63())))
	ids := make([]string, 0, len(out.Sounds))
	for _, q := range out.Sounds {
		ids = append(ids, q.ID)
	}
	out.ID, err = s.keepRound(ctx, user, GameEar, level, ids, now)
	return out, err
}

// missedItems is a few of what a learner gets wrong in a game with sentences or
// words of its own, by their ids there.
func (s *Store) missedItems(ctx context.Context, user uuid.UUID, prefix string) ([]string, error) {
	rows, err := s.pool.Query(ctx, `
		select substr(item, length($3) + 1) from mistakes
		where user_id = $1 and kind = $2 and resolved_at is null and starts_with(item, $3)
		order by random() limit $4`, user, MistakeBank, prefix, gameMistakes)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

// earMistake asks for a word heard wrong again, in writing: which of them is
// said so.
func earMistake(id string) NewMistake {
	q, _ := ear.Find(id)
	d := MistakeDetail{Answer: q.Word}
	means := make([]string, 0, len(q.Options))
	for _, w := range q.Options {
		d.Options = append(d.Options, w.Word)
		means = append(means, fmt.Sprintf("%s /%s/: %s", w.Word, w.IPA, w.MeaningVi))
		if w.Word == q.Word {
			d.Prompt = "/" + w.IPA + "/ = ___"
		}
	}
	d.Explain = strings.Join(means, "; ") + ". " + q.Why
	return NewMistake{Kind: MistakeBank, Item: earItem + id, Source: FromGame, Detail: d}
}

// huntItem starts the name a hunt's sentence is kept under among the mistakes:
// asked again there as a bank question is.
const huntItem = "hunt:"

// earItem is the same for a word of Tai thính.
const earItem = "ear:"

// keepRound remembers what a round gave out, for its result to be checked by.
func (s *Store) keepRound(ctx context.Context, user uuid.UUID, game, level string, words []string, now time.Time) (uuid.UUID, error) {
	var id uuid.UUID
	// Rounds nobody finished are of no use by the next day.
	if _, err := s.pool.Exec(ctx, `delete from game_rounds where user_id = $1 and at < $2`, user, now.Add(-24*time.Hour)); err != nil {
		return id, err
	}
	err := s.pool.QueryRow(ctx, `
		insert into game_rounds (user_id, game, level, words, at) values ($1, $2, $3, $4, $5) returning id`,
		user, game, level, words, now).Scan(&id)
	return id, err
}

// GameAnswer is how one word of a round went.
type GameAnswer struct {
	Word  string `json:"word"`
	Right bool   `json:"right"`
}

// GamePlay is a finished game, its answers in the order they were given.
type GamePlay struct {
	Round   uuid.UUID    `json:"round"`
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
	// Points is what the play is worth on the week's board.
	Points int `json:"points"`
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
	if Games[game] == 0 {
		return out, ErrNoGame
	}
	if len(play.Answers) > Games[game] {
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
		// Sent again: kept already, and answered as it was but for the coins.
		var level string
		err := tx.QueryRow(ctx, `
			select p.score, p.points, (select max(b.score) from game_plays b where b.user_id = p.user_id and b.game = p.game and b.level = p.level)
			from game_plays p where p.user_id = $1 and p.play_key = $2 and p.game = $3`, user, play.Round, game).
			Scan(&out.Score, &out.Points, &out.Best)
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		// The round is used up by its result.
		var drawn []string
		var began time.Time
		err = tx.QueryRow(ctx, `delete from game_rounds where id = $1 and user_id = $2 and game = $3 returning level, words, at`,
			play.Round, user, game).Scan(&level, &drawn, &began)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrGameSheet
		}
		if err != nil {
			return err
		}
		for _, w := range words {
			if !slices.Contains(drawn, w) {
				return ErrGameSheet
			}
		}
		if now.Sub(began) < time.Duration(len(words))*gamePace[game] {
			return ErrGameSheet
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
		if game != GameHunt && game != GameCafe && game != GameEar && len(known) != len(words) {
			return ErrGameSheet
		}

		_, start, end := VietnamDay(now)
		var plays int
		var paid bool
		if err := tx.QueryRow(ctx, `
			select count(*)::int, coalesce(max(score), 0)::int,
			       (select exists (select 1 from game_plays where user_id = $1 and game = $2 and right_n >= $4 and at >= $5 and at < $6))
			from game_plays where user_id = $1 and game = $2 and level = $3`,
			user, game, level, gameRight, start, end).Scan(&plays, &out.Best, &paid); err != nil {
			return err
		}
		out.Score = score
		out.Points = score * GameWeight[level] / 100
		if _, err := tx.Exec(ctx, `
			insert into game_plays (user_id, play_key, game, level, score, points, right_n, wrong_n, streak, at)
			values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
			user, play.Round, game, level, score, out.Points, right, len(words)-right, streak, now); err != nil {
			return err
		}
		out.Record = plays > 0 && score > out.Best
		out.Best = max(out.Best, score)
		if right >= gameRight && !paid {
			out.Coins = activityPoints[ActGame]
		}
		var wrong []NewMistake
		for _, a := range play.Answers {
			// An order is made up for its round: there is nothing to ask again.
			if a.Right || game == GameCafe {
				continue
			}
			if game == GameEar {
				wrong = append(wrong, earMistake(a.Word))
				continue
			}
			if game == GameHunt {
				l := hunt.Lines[a.Word]
				wrong = append(wrong, NewMistake{Kind: MistakeBank, Item: huntItem + l.ID, Source: FromGame, Detail: MistakeDetail{
					Prompt: l.Prompt, Options: l.Options, Answer: l.Options[1], Explain: l.Why}})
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

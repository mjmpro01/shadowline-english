package store

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"math/rand"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shadowline/server/internal/arena"
	"github.com/shadowline/server/internal/bank"
)

// Word duels against the tower. The server keeps the duel and decides every
// answer; the browser is sent the question without its answer, and what each
// answer did.

// Refusals a duel can give.
var (
	ErrFloorLocked = errors.New("that floor is not open yet")
	ErrNoEnergy    = errors.New("no energy left for a duel")
	ErrDuelOver    = errors.New("that duel is over")
	ErrDuelStale   = errors.New("that answer is for a turn already played")
)

// reviewWords is how many words of their own a learner needs before every
// question is about one of them; with fewer, every other question is.
const reviewWords = 8

// DuelView is a duel as the browser sees it: never the answer.
type DuelView struct {
	ID       int64          `json:"id"`
	Floor    int            `json:"floor"`
	Opponent arena.Opponent `json:"opponent"`
	State    string         `json:"state"`
	HP       int            `json:"hp"`
	HPMax    int            `json:"hpMax"`
	OppHP    int            `json:"oppHp"`
	OppMax   int            `json:"oppMax"`
	Rage     int            `json:"rage"`
	Combo    int            `json:"combo"`
	Turn     int            `json:"turn"`
	// Question is nil once the duel is over.
	Question *arena.Question `json:"question"`
	Block    bool            `json:"block"`
	// Seconds is the time the question gives; Deadline when it runs out.
	Seconds  int       `json:"seconds"`
	Deadline time.Time `json:"deadline"`
	Right    int       `json:"right"`
	Wrong    int       `json:"wrong"`
	// What a win paid.
	Coins int `json:"coins"`
	XP    int `json:"xp"`
	// Bonus is a boss's first-clear bonus, paid besides Coins.
	Bonus      int      `json:"bonus"`
	LevelUp    bool     `json:"levelUp"`
	FirstClear bool     `json:"firstClear"`
	Words      []string `json:"words"`
	// Kind is "tower" or "pvp"; RatingDelta what a duel against a shadow did
	// to the learner's rating.
	Kind        string `json:"kind"`
	RatingDelta int    `json:"ratingDelta"`
	// The learner's skill in this duel; Shield is hits a stun still shrugs
	// off, Focus the questions after this one a focus skill still lengthens.
	Skill  string `json:"skill"`
	Shield int    `json:"shield"`
	Focus  int    `json:"focus"`
	// Voice is a duel whose questions are said aloud.
	Voice bool `json:"voice"`
	// The ultimate: ready to arm now, or spent this duel.
	UltimateReady bool `json:"ultimateReady"`
	UltimateUsed  bool `json:"ultimateUsed"`
	// A fight with the week's boss: the damage this duel did, and the shared
	// health left of the boss and its most.
	BossDamage int `json:"bossDamage,omitempty"`
	BossHP     int `json:"bossHp,omitempty"`
	BossHPMax  int `json:"bossHpMax,omitempty"`
}

// DuelTurn is what one answer did.
type DuelTurn struct {
	arena.Result
	Right  bool        `json:"right"`
	Late   bool        `json:"late"`
	Answer string      `json:"answer"`
	Entry  arena.Entry `json:"entry"`
	// Explain is why a grammar question's answer is right, in Vietnamese.
	Explain string `json:"explain,omitempty"`
	// Said is the words of a line said aloud, each heard or not.
	Said []arena.SaidWord `json:"said,omitempty"`
}

type duelRow struct {
	id                      int64
	floor                   int
	state                   string
	hp, hpMax, atk, def     int
	answerTime, rageStat    int
	oppHP, oppMax           int
	rage, combo, turn       int
	question                arena.Question
	block                   bool
	issuedAt, deadline      time.Time
	asked, reviewed         []string
	right, wrong, coins, xp int
	bonus                   int
	levelUp, firstClear     bool
	kind                    string
	opponent                arena.Opponent
	opponentUser            *uuid.UUID
	ratingDelta             int
	skill                   string
	tier, shield, focus     int
	ultimateUsed            bool
	voice                   bool
}

// opponentSnap is an opponent as kept with a duel: every number the rules
// read, which the browser is not sent.
type opponentSnap struct {
	arena.Opponent
	TimeDelta, Telegraph int
	Kinds                []string
	Levels               []string
}

func snapOf(o arena.Opponent) opponentSnap {
	return opponentSnap{o, o.TimeDelta, o.Telegraph, o.Kinds, o.Levels}
}

func (s opponentSnap) opponent() arena.Opponent {
	o := s.Opponent
	o.TimeDelta, o.Telegraph, o.Kinds, o.Levels = s.TimeDelta, s.Telegraph, s.Kinds, s.Levels
	// A duel started before its words came from the word bank kept a band of
	// ranks instead: it draws from every level.
	if len(o.Levels) == 0 {
		o.Levels = WordbankLevels
	}
	return o
}

const duelColumns = `id, floor, state, hp, hp_max, atk, def, answer_time, rage_stat, opp_hp, opp_max,
	rage, combo, turn, question, q_word, q_answer, q_block, issued_at, deadline, asked, reviewed,
	right_count, wrong_count, coins, xp, level_up, first_clear,
	kind, opponent, opponent_user, rating_delta, skill, tier, shield, focus, bonus, ultimate_used, voice`

func scanDuel(row pgx.Row) (duelRow, error) {
	var d duelRow
	var raw, opp []byte
	err := row.Scan(&d.id, &d.floor, &d.state, &d.hp, &d.hpMax, &d.atk, &d.def, &d.answerTime, &d.rageStat,
		&d.oppHP, &d.oppMax, &d.rage, &d.combo, &d.turn, &raw, &d.question.Word, &d.question.Answer, &d.block,
		&d.issuedAt, &d.deadline, &d.asked, &d.reviewed, &d.right, &d.wrong, &d.coins, &d.xp,
		&d.levelUp, &d.firstClear, &d.kind, &opp, &d.opponentUser, &d.ratingDelta,
		&d.skill, &d.tier, &d.shield, &d.focus, &d.bonus, &d.ultimateUsed, &d.voice)
	if err != nil {
		return d, err
	}
	if opp != nil {
		var snap opponentSnap
		if err := json.Unmarshal(opp, &snap); err != nil {
			return d, err
		}
		d.opponent = snap.opponent()
		if d.opponent.Character.ID == "" {
			// Kept before opponents were characters: drawn as the floor's, or
			// a shadow as the beggar.
			floor, _ := arena.Floor(d.floor)
			d.opponent.Character = floor.Character
			if d.kind == "pvp" {
				d.opponent.Character = characterOf("")
			}
		}
	} else {
		// A tower duel from before opponents were kept with their duel.
		d.opponent, _ = arena.Floor(d.floor)
	}
	word, answer := d.question.Word, d.question.Answer
	if err := json.Unmarshal(raw, &d.question); err != nil {
		return d, err
	}
	d.question.Word, d.question.Answer = word, answer
	return d, nil
}

func (d duelRow) view() DuelView {
	v := DuelView{
		ID: d.id, Floor: d.floor, Opponent: d.opponent, State: d.state, Kind: d.kind, RatingDelta: d.ratingDelta,
		HP: d.hp, HPMax: d.hpMax, OppHP: d.oppHP, OppMax: d.oppMax,
		Rage: d.rage, Combo: d.combo, Turn: d.turn, Block: d.block,
		Seconds: int(d.deadline.Sub(d.issuedAt).Round(time.Second) / time.Second), Deadline: d.deadline,
		Right: d.right, Wrong: d.wrong, Coins: d.coins, XP: d.xp, Bonus: d.bonus,
		LevelUp: d.levelUp, FirstClear: d.firstClear, Words: d.reviewed,
		Skill: d.skill, Shield: d.shield, Focus: d.focus, Voice: d.voice,
		UltimateUsed:  d.ultimateUsed,
		UltimateReady: d.state == "active" && arena.UltimateReady(d.hp, d.hpMax, d.combo, d.ultimateUsed),
	}
	if v.Words == nil {
		v.Words = []string{}
	}
	if d.kind == "boss" {
		v.BossDamage = d.oppMax - d.oppHP
	}
	if d.state == "active" {
		q := d.question
		v.Question = &q
	}
	return v
}

// fighterRow is a fighter locked for a duel.
type fighterRow struct {
	level, xp, floor int
	rating           int
	energy           int
	energyAt         time.Time
}

func lockFighter(ctx context.Context, tx pgx.Tx, user uuid.UUID) (fighterRow, error) {
	var f fighterRow
	err := tx.QueryRow(ctx, `
		select level, xp, floor, rating, energy, energy_at from fighters where user_id = $1 for update`, user).
		Scan(&f.level, &f.xp, &f.floor, &f.rating, &f.energy, &f.energyAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return f, ErrNoFighter
	}
	return f, err
}

// fighterCharacter is the character a fighter plays now.
func fighterCharacter(ctx context.Context, tx pgx.Tx, user uuid.UUID) (arena.Character, error) {
	var id string
	if err := tx.QueryRow(ctx, `select character from fighters where user_id = $1`, user).Scan(&id); err != nil {
		return arena.Character{}, err
	}
	return characterOf(id), nil
}

// addEnergy gives a fighter energy for practice, up to the most they can
// save. A learner with no fighter yet has none to give.
func addEnergy(ctx context.Context, tx pgx.Tx, user uuid.UUID, n int, now time.Time) error {
	if n <= 0 {
		return nil
	}
	f, err := lockFighter(ctx, tx, user)
	if errors.Is(err, ErrNoFighter) {
		return nil
	}
	if err != nil {
		return err
	}
	current, _ := arena.Energy(f.energy, f.energyAt, now)
	energy, at := arena.SetEnergy(f.energy, f.energyAt, now, current+n)
	_, err = tx.Exec(ctx, `update fighters set energy = $2, energy_at = $3 where user_id = $1`, user, energy, at)
	return err
}

// duelWord is the word for the next question, always one of the word bank's:
// the learner's own, due ones first, not asked yet this duel; or, for a
// learner with few of them yet, now and then one of the floor's levels.
//
// Only words of the bank, so every meaning on offer is its short Vietnamese
// one, and a word the learner tapped in a clip, with only an English
// definition, never stands out among them as the right answer.
func duelWord(ctx context.Context, tx pgx.Tx, user uuid.UUID, o arena.Opponent, asked []string, turn int) (arena.Entry, bool, error) {
	if asked == nil {
		asked = []string{} // nil goes to Postgres as null, and "= any(null)" matches nothing
	}
	var mine int
	if err := tx.QueryRow(ctx, `
		select count(*)::int from vocab_words v join wordbank w on w.word = lower(v.word)
		where v.user_id = $1`, user).Scan(&mine); err != nil {
		return arena.Entry{}, false, err
	}
	var e arena.Entry
	if mine > 0 && (mine >= reviewWords || turn%2 == 1) {
		err := tx.QueryRow(ctx, `
			select w.word, coalesce(nullif(g.ipa, ''), v.ipa, ''), w.meaning_vi, w.example, w.example_vi
			from vocab_words v join wordbank w on w.word = lower(v.word)
			left join glosses g on g.word = w.word
			where v.user_id = $1 and not (w.word = any($2))
			order by v.due_at, v.created_at limit 1`, user, asked).
			Scan(&e.Word, &e.IPA, &e.Meaning, &e.Sentence, &e.SentenceVi)
		if err == nil {
			return e, true, nil
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			return e, false, err
		}
	}
	err := tx.QueryRow(ctx, `
		select w.word, coalesce(g.ipa, ''), w.meaning_vi, w.example, w.example_vi
		from wordbank w left join glosses g on g.word = w.word
		where w.level = any($1) and not (w.word = any($2))
		order by random() limit 1`, o.Levels, asked).
		Scan(&e.Word, &e.IPA, &e.Meaning, &e.Sentence, &e.SentenceVi)
	if errors.Is(err, pgx.ErrNoRows) {
		return e, false, nil
	}
	return e, err == nil, err
}

// duelWrongAnswers are other words of the floor's levels to choose among.
func duelWrongAnswers(ctx context.Context, tx pgx.Tx, o arena.Opponent, target string) ([]arena.Entry, error) {
	rows, err := tx.Query(ctx, `
		select w.word, coalesce(g.ipa, ''), w.meaning_vi
		from wordbank w left join glosses g on g.word = w.word
		where w.level = any($1) and w.word <> $2
		order by random() limit 16`, o.Levels, target)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (arena.Entry, error) {
		var e arena.Entry
		err := r.Scan(&e.Word, &e.IPA, &e.Meaning)
		return e, err
	})
}

// duelAsk makes the next question: one of the floor's kinds, or a quick
// listen for the opponent's big attack. In a voice duel all the rest
// are said aloud.
func duelAsk(ctx context.Context, tx pgx.Tx, user uuid.UUID, o arena.Opponent, asked []string, turn int, block, voice bool, r *rand.Rand) (arena.Question, error) {
	kinds := o.Kinds
	if voice {
		kinds = []string{arena.AskSay}
	}
	if block {
		kinds = []string{arena.AskListen}
	}
	// A grammar question is drawn from the bank, as often as the floor's
	// kinds say; the rest are about a word.
	if len(kinds) > 0 && kinds[r.Intn(len(kinds))] == arena.AskGrammar {
		q, ok, err := duelGrammar(ctx, tx, o.Levels, asked, r)
		if err != nil || ok {
			return q, err
		}
	}
	kinds = slices.DeleteFunc(slices.Clone(kinds), func(k string) bool { return k == arena.AskGrammar })
	if len(kinds) == 0 {
		kinds = []string{arena.AskMeaning}
	}
	for try := 0; try < 6; try++ {
		target, ok, err := duelWord(ctx, tx, user, o, asked, turn)
		if err != nil {
			return arena.Question{}, err
		}
		if !ok {
			// Every word asked already: start the list again.
			asked = nil
			continue
		}
		pool, err := duelWrongAnswers(ctx, tx, o, target.Word)
		if err != nil {
			return arena.Question{}, err
		}
		for _, i := range r.Perm(len(kinds)) {
			if q, ok := arena.NewQuestion(kinds[i], target, pool, r); ok {
				return q, nil
			}
		}
		asked = append(asked, target.Word)
	}
	return arena.Question{}, errors.New("no word to ask about")
}

// duelGrammar is a grammar question from the bank at one of the levels, not
// one asked already in this duel: its word is the bank question's id.
func duelGrammar(ctx context.Context, tx pgx.Tx, levels, asked []string, r *rand.Rand) (arena.Question, bool, error) {
	if asked == nil {
		asked = []string{}
	}
	var raw []byte
	err := tx.QueryRow(ctx, `
		select content from bank_items where level = any($1) and type = $2 and not (id = any($3))
		order by random() limit 1`, levels, bank.TypeGV, asked).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return arena.Question{}, false, nil
	}
	if err != nil {
		return arena.Question{}, false, err
	}
	var it bank.Item
	if err := json.Unmarshal(raw, &it); err != nil {
		return arena.Question{}, false, err
	}
	if it.Answer < 0 || it.Answer >= len(it.Options) {
		return arena.Question{}, false, nil
	}
	options := slices.Clone(it.Options)
	r.Shuffle(len(options), func(a, b int) { options[a], options[b] = options[b], options[a] })
	return arena.Question{Kind: arena.AskGrammar, Prompt: it.Stem, Options: options, Word: it.ID, Answer: it.Options[it.Answer]}, true, nil
}

// duelReview moves a word's flashcard schedule for an answer, the way the
// flashcard screen would. Words not in the learner's vocabulary have none.
func duelReview(ctx context.Context, tx pgx.Tx, user uuid.UUID, word string, right bool, now time.Time) error {
	var id uuid.UUID
	var current int
	err := tx.QueryRow(ctx, `
		select id, interval_days from vocab_words where user_id = $1 and word = $2 for update`,
		user, word).Scan(&id, &current)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	status, next := "learning", Forgotten(now)
	if right {
		status, next = "known", Recalled(current, now)
	}
	_, err = tx.Exec(ctx, `
		update vocab_words set status = $2, reviewed_at = $3, interval_days = $4, due_at = $5
		where id = $1`, id, status, now, next.IntervalDays, next.DueAt)
	return err
}

func newDuelRand() *rand.Rand { return rand.New(rand.NewSource(time.Now().UnixNano())) }

func activeDuel(ctx context.Context, tx pgx.Tx, user uuid.UUID) (*duelRow, error) {
	d, err := scanDuel(tx.QueryRow(ctx, `
		select `+duelColumns+` from duels where user_id = $1 and state = 'active' for update`, user))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &d, nil
}

// setQuestion puts the next question on a duel, with its time: more of it
// while a focus skill lasts.
func (d *duelRow) setQuestion(q arena.Question, o arena.Opponent, block bool, now time.Time) {
	d.question, d.block, d.issuedAt = q, block, now
	focused := d.focus > 0
	if focused {
		d.focus--
	}
	d.deadline = now.Add(time.Duration(arena.AnswerSeconds(d.answerTime, o, q.Kind, block, focused)) * time.Second)
	d.asked = append(d.asked, q.Word)
}

func saveDuel(ctx context.Context, tx pgx.Tx, d *duelRow) error {
	raw, err := json.Marshal(d.question)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		update duels set state = $2, hp = $3, opp_hp = $4, rage = $5, combo = $6, turn = $7,
		       question = $8, q_word = $9, q_answer = $10, q_block = $11, issued_at = $12, deadline = $13,
		       asked = $14, reviewed = $15, right_count = $16, wrong_count = $17, coins = $18, xp = $19,
		       shield = $20, level_up = $21, first_clear = $22, rating_delta = $23, focus = $24, bonus = $25,
		       ultimate_used = $26, voice = $27,
		       ended_at = case when $2 = 'active' then null else now() end
		where id = $1`,
		d.id, d.state, d.hp, d.oppHP, d.rage, d.combo, d.turn, raw, d.question.Word, d.question.Answer,
		d.block, d.issuedAt, d.deadline, d.asked, d.reviewed, d.right, d.wrong, d.coins, d.xp, d.shield,
		d.levelUp, d.firstClear, d.ratingDelta, d.focus, d.bonus, d.ultimateUsed, d.voice)
	return err
}

// StartDuel starts a duel on a floor, for a unit of energy, or answers the
// duel already under way. A voice duel is one to say aloud.
func (s *Store) StartDuel(ctx context.Context, user uuid.UUID, floor int, voice bool, now time.Time) (DuelView, error) {
	o, ok := arena.Floor(floor)
	if !ok {
		return DuelView{}, ErrNotFound
	}
	var view DuelView
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		f, err := lockFighter(ctx, tx, user)
		if err != nil {
			return err
		}
		if d, err := activeDuel(ctx, tx, user); err != nil || d != nil {
			if d != nil {
				view = d.view()
			}
			return err
		}
		if floor > f.floor {
			return ErrFloorLocked
		}
		view, err = s.openDuel(ctx, tx, user, f, "tower", floor, o, nil, voice, now)
		return err
	})
	return view, err
}

// openDuel spends a unit of energy and starts a duel against an opponent,
// kept with the duel as they are now.
func (s *Store) openDuel(ctx context.Context, tx pgx.Tx, user uuid.UUID, f fighterRow, kind string, floor int, o arena.Opponent, oppUser *uuid.UUID, voice bool, now time.Time) (DuelView, error) {
	energy, _ := arena.Energy(f.energy, f.energyAt, now)
	if energy < 1 {
		return DuelView{}, ErrNoEnergy
	}
	energy, at := arena.SetEnergy(f.energy, f.energyAt, now, energy-1)
	if _, err := tx.Exec(ctx, `update fighters set energy = $2, energy_at = $3 where user_id = $1`, user, energy, at); err != nil {
		return DuelView{}, err
	}
	c, err := fighterCharacter(ctx, tx, user)
	if err != nil {
		return DuelView{}, err
	}
	stats := arena.StatsOf(f.level, c)
	d := duelRow{
		floor: floor, state: "active", hp: stats.HP, hpMax: stats.HP, atk: stats.Atk, def: stats.Def,
		answerTime: stats.Time, rageStat: stats.Rage, oppHP: o.HP, oppMax: o.HP, turn: 1,
		kind: kind, opponent: o, opponentUser: oppUser, voice: voice,
		skill: c.Skill.Kind, tier: arena.TierRank(c.Tier),
	}
	q, err := duelAsk(ctx, tx, user, o, nil, 1, false, voice, newDuelRand())
	if err != nil {
		return DuelView{}, err
	}
	d.setQuestion(q, o, false, now)
	raw, err := json.Marshal(d.question)
	if err != nil {
		return DuelView{}, err
	}
	opp, err := json.Marshal(snapOf(o))
	if err != nil {
		return DuelView{}, err
	}
	if err := tx.QueryRow(ctx, `
		insert into duels (user_id, floor, hp, hp_max, atk, def, answer_time, rage_stat, opp_hp, opp_max,
		                   question, q_word, q_answer, issued_at, deadline, asked, kind, opponent, opponent_user,
		                   skill, tier, voice)
		values ($1, $2, $3, $3, $4, $5, $6, $7, $8, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20) returning id`,
		user, floor, d.hp, d.atk, d.def, d.answerTime, d.rageStat, d.oppHP, raw, q.Word, q.Answer,
		d.issuedAt, d.deadline, d.asked, kind, opp, oppUser, d.skill, d.tier, voice).Scan(&d.id); err != nil {
		return DuelView{}, err
	}
	return d.view(), nil
}

// ActiveDuel is the duel under way, or nil.
func (s *Store) ActiveDuel(ctx context.Context, user uuid.UUID) (*DuelView, error) {
	d, err := scanDuel(s.pool.QueryRow(ctx, `
		select `+duelColumns+` from duels where user_id = $1 and state = 'active'`, user))
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	v := d.view()
	if err := withBoss(ctx, s.pool, &v); err != nil {
		return nil, err
	}
	return &v, nil
}

// AnswerDuel plays one answer: right and in time hits the opponent, wrong or
// late and they hit back. turn is the turn the answer is for: a second answer
// to the same turn is refused, so a double tap is played once.
func (s *Store) AnswerDuel(ctx context.Context, user uuid.UUID, id int64, turn int, answer string, _, _ bool, now time.Time) (DuelTurn, DuelView, error) {
	var out DuelTurn
	var view DuelView
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		f, err := lockFighter(ctx, tx, user)
		if err != nil {
			return err
		}
		d, err := activeDuel(ctx, tx, user)
		if err != nil {
			return err
		}
		if d == nil || d.id != id {
			return ErrDuelOver
		}
		if turn != d.turn {
			return ErrDuelStale
		}
		o := d.opponent
		q := d.question
		out.Late = now.After(d.deadline.Add(arena.Grace))
		out.Right = !out.Late && q.Right(answer)
		elapsed, allowed := now.Sub(d.issuedAt), d.deadline.Sub(d.issuedAt)
		if q.Kind == arena.AskSay {
			same, err := soundAlike(ctx, tx, q.Prompt, answer)
			if err != nil {
				return err
			}
			var share float64
			out.Said, share = arena.Heard(q.Prompt, answer, same)
			out.Right = !out.Late && share >= arena.SayPass
			elapsed = arena.SayElapsed(share, allowed)
		}
		out.Answer = q.Answer
		out.Entry = arena.Entry{Word: q.Word}
		var grammar []NewMistake
		if q.Kind == arena.AskGrammar {
			// The sentence filled in, and why: not a word to look up.
			if grammar, err = bankMistakes(ctx, tx, []WrongAnswer{{Kind: MistakeBank, Item: q.Word}}, "", FromDuel); err != nil {
				return err
			}
			out.Entry = arena.Entry{}
			if len(grammar) == 1 {
				out.Entry.Word = strings.Replace(grammar[0].Detail.Prompt, "___", q.Answer, 1)
				out.Explain = grammar[0].Detail.Explain
			}
		} else {
			_ = tx.QueryRow(ctx, `
			select coalesce(nullif(g.ipa, ''), v.ipa, ''),
			       coalesce(b.meaning_vi, nullif(g.meaning, ''), v.meaning, '')
			from (select $2::text as word) w
			left join wordbank b on b.word = w.word
			left join glosses g on g.word = w.word
			left join vocab_words v on v.user_id = $1 and v.word = w.word`, user, q.Word).
				Scan(&out.Entry.IPA, &out.Entry.Meaning)
		}

		// The big moves fire by themselves on a right answer: the ultimate
		// once it is ready, otherwise the skill once rage is full (a big
		// attack coming is blocked first). A wrong answer costs neither.
		// What the app asked for no longer matters.
		useUltimate := out.Right && arena.UltimateReady(d.hp, d.hpMax, d.combo, d.ultimateUsed)
		useSpecial := out.Right && !useUltimate && !d.block && d.rage >= arena.RageFull
		if useUltimate {
			d.ultimateUsed = true
		}

		out.Result = arena.Resolve(arena.Fight{
			Atk: d.atk, Def: d.def, RageStat: d.rageStat, OppAtk: o.Atk, OppDef: o.Def,
			Rage: d.rage, Combo: d.combo, Block: d.block, Special: useSpecial, Ultimate: useUltimate,
			Elapsed: elapsed, Allowed: allowed,
			Right: out.Right, HP: d.hp, OppHP: d.oppHP,
			Skill: d.skill, Tier: d.tier, MaxHP: d.hpMax, Shield: d.shield,
		})
		d.hp, d.oppHP, d.rage, d.combo, d.shield = out.HP, out.OppHP, out.Rage, out.Combo, out.Shield
		// What the day's quests count: specials landed, fast answers.
		special, fast := 0, 0
		if out.Move == arena.MoveSpecial || out.Move == arena.MoveUltimate {
			special = 1
		}
		if out.Right && out.Speed >= arena.FastSpeed && q.Kind != arena.AskSay {
			fast = 1
		}
		if special+fast > 0 {
			if _, err := tx.Exec(ctx, `update duels set specials = specials + $2, fast = fast + $3 where id = $1`,
				d.id, special, fast); err != nil {
				return err
			}
		}
		if out.Focus > 0 {
			d.focus = out.Focus
		}
		if out.Right {
			d.right++
		} else {
			d.wrong++
			// A word missed in a duel goes to the review; a grammar question
			// as itself.
			if len(grammar) > 0 {
				if err := recordMistakes(ctx, tx, user, grammar, now); err != nil {
					return err
				}
			} else if q.Word != "" && q.Kind != arena.AskGrammar {
				m, err := wordMistake(ctx, tx, q.Word, FromDuel, MistakeDetail{})
				if err != nil {
					return err
				}
				if q.Kind == arena.AskSay {
					m.Kind = MistakeSay
				}
				if m.Detail.MeaningVi != "" {
					if err := recordMistakes(ctx, tx, user, []NewMistake{m}, now); err != nil {
						return err
					}
				}
			}
		}
		if q.Kind != arena.AskGrammar && !slices.Contains(d.reviewed, q.Word) {
			// Reading a word out does not show its meaning is known.
			if q.Kind != arena.AskSay {
				if err := duelReview(ctx, tx, user, q.Word, out.Right, now); err != nil {
					return err
				}
			}
			d.reviewed = append(d.reviewed, q.Word)
		}

		switch {
		case d.kind == "boss" && (d.hp <= 0 || d.turn >= arena.BossTurns):
			if err := s.bossFinish(ctx, tx, user, d, f); err != nil {
				return err
			}
		case d.oppHP <= 0 && d.kind == "pvp":
			if err := s.pvpFinish(ctx, tx, user, d, f, true, now); err != nil {
				return err
			}
		case d.oppHP <= 0:
			if err := s.win(ctx, tx, user, d, f, o); err != nil {
				return err
			}
		case d.hp <= 0 && d.kind == "pvp":
			if err := s.pvpFinish(ctx, tx, user, d, f, false, now); err != nil {
				return err
			}
		case d.hp <= 0:
			// Knocked out: the energy is already spent; nothing else is taken.
			d.state = "lost"
		default:
			d.turn++
			block := arena.IsTelegraph(d.turn, o)
			next, err := duelAsk(ctx, tx, user, o, d.asked, d.turn, block, d.voice, newDuelRand())
			if err != nil {
				return err
			}
			d.setQuestion(next, o, block, now)
		}
		if err := saveDuel(ctx, tx, d); err != nil {
			return err
		}
		view = d.view()
		return withBoss(ctx, tx, &view)
	})
	return out, view, err
}

// win pays for a duel won: the floor's coins, twice over the first time it
// falls, when the next floor opens, and a boss's bonus then too; and
// experience.
func (s *Store) win(ctx context.Context, tx pgx.Tx, user uuid.UUID, d *duelRow, f fighterRow, o arena.Opponent) error {
	d.state = "won"
	d.coins, d.xp = o.Coins, o.XP
	tag, err := tx.Exec(ctx, `insert into duel_clears (user_id, floor) values ($1, $2) on conflict do nothing`, user, d.floor)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 1 {
		d.firstClear = true
		d.coins *= 2
		f.floor = max(f.floor, min(d.floor+1, len(arena.Tower)))
	}
	if err := credit(ctx, tx, user, "duel", o.ID, d.coins); err != nil {
		return err
	}
	if d.firstClear && d.kind != "pvp" {
		if d.bonus = arena.BossBonus(d.floor); d.bonus > 0 {
			if err := credit(ctx, tx, user, "boss", o.ID, d.bonus); err != nil {
				return err
			}
		}
	}
	level, xp := arena.AddXP(f.level, f.xp, d.xp)
	d.levelUp = level > f.level
	if _, err := tx.Exec(ctx, `update fighters set level = $2, xp = $3, floor = $4 where user_id = $1`,
		user, level, xp, f.floor); err != nil {
		return err
	}
	return nil
}

// soundAlike is which words said sound the same as one of the line's though
// spelled another way: "sea" heard for "see".
func soundAlike(ctx context.Context, tx pgx.Tx, line, said string) (func(a, b string) bool, error) {
	rows, err := tx.Query(ctx, `
		select a.word, b.word from glosses a join glosses b on b.ipa = a.ipa and b.word <> a.word
		where a.ipa <> '' and a.word = any($1) and b.word = any($2)`,
		append([]string{}, arena.SaidWords(line)...), append([]string{}, arena.SaidWords(said)...))
	if err != nil {
		return nil, err
	}
	pairs := map[[2]string]bool{}
	var a, b string
	_, err = pgx.ForEachRow(rows, []any{&a, &b}, func() error {
		pairs[[2]string{a, b}] = true
		return nil
	})
	return func(a, b string) bool { return pairs[[2]string{a, b}] }, err
}

// QuietDuel turns a voice duel into one answered by choosing, for a learner who
// cannot speak now or whose browser does not hear them: this turn is asked
// again another way, with its time. There is no turning back in the same duel.
func (s *Store) QuietDuel(ctx context.Context, user uuid.UUID, now time.Time) (DuelView, error) {
	var view DuelView
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := lockFighter(ctx, tx, user); err != nil {
			return err
		}
		d, err := activeDuel(ctx, tx, user)
		if err != nil {
			return err
		}
		if d == nil {
			return ErrDuelOver
		}
		if d.voice {
			d.voice = false
			if d.question.Kind == arena.AskSay {
				q, err := duelAsk(ctx, tx, user, d.opponent, d.asked, d.turn, d.block, false, newDuelRand())
				if err != nil {
					return err
				}
				d.setQuestion(q, d.opponent, d.block, now)
			}
			if err := saveDuel(ctx, tx, d); err != nil {
				return err
			}
		}
		view = d.view()
		return nil
	})
	return view, err
}

// FleeDuel gives up the duel under way.
func (s *Store) FleeDuel(ctx context.Context, user uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `
		update duels set state = 'fled', ended_at = now() where user_id = $1 and state = 'active'`, user)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrDuelOver
	}
	return err
}

// TowerFloor is one floor as a learner sees it.
type TowerFloor struct {
	arena.Opponent
	Locked  bool `json:"locked"`
	Cleared bool `json:"cleared"`
}

// TowerView is the tower, a fighter's energy, and the duel under way.
type TowerView struct {
	Floors     []TowerFloor `json:"floors"`
	Energy     int          `json:"energy"`
	EnergyMax  int          `json:"energyMax"`
	NextEnergy *time.Time   `json:"nextEnergy"`
	// NextEnergyIn is the minutes until then, rounded up; 0 when full.
	NextEnergyIn int    `json:"nextEnergyIn"`
	Level        int    `json:"level"`
	XP           int    `json:"xp"`
	XPNext       int    `json:"xpNext"`
	ActiveDuel   *int64 `json:"activeDuel"`
	Rating       int    `json:"rating"`
	PvPWins      int    `json:"pvpWins"`
	PvPLosses    int    `json:"pvpLosses"`
}

// TowerOf is the tower as a learner stands in it.
func (s *Store) TowerOf(ctx context.Context, user uuid.UUID, now time.Time) (TowerView, error) {
	out := TowerView{EnergyMax: arena.EnergyMax, Floors: []TowerFloor{}}
	var f fighterRow
	err := s.pool.QueryRow(ctx, `
		select level, xp, floor, energy, energy_at, rating, pvp_wins, pvp_losses from fighters where user_id = $1`, user).
		Scan(&f.level, &f.xp, &f.floor, &f.energy, &f.energyAt, &out.Rating, &out.PvPWins, &out.PvPLosses)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, ErrNoFighter
	}
	if err != nil {
		return out, err
	}
	energy, next := arena.Energy(f.energy, f.energyAt, now)
	out.Energy, out.Level, out.XP, out.XPNext = energy, f.level, f.xp, arena.XPForNext(f.level)
	if !next.IsZero() {
		out.NextEnergy = &next
		out.NextEnergyIn = max(1, int(math.Ceil(next.Sub(now).Minutes())))
	}
	rows, err := s.pool.Query(ctx, `select floor from duel_clears where user_id = $1`, user)
	if err != nil {
		return out, err
	}
	cleared, err := pgx.CollectRows(rows, pgx.RowTo[int])
	if err != nil {
		return out, err
	}
	for _, o := range arena.Tower {
		out.Floors = append(out.Floors, TowerFloor{Opponent: o, Locked: o.Floor > f.floor, Cleared: slices.Contains(cleared, o.Floor)})
	}
	var active int64
	if err := s.pool.QueryRow(ctx, `select id from duels where user_id = $1 and state = 'active'`, user).Scan(&active); err == nil {
		out.ActiveDuel = &active
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return out, err
	}
	return out, nil
}

// DuelAnswerKey is the answer to the question a learner is being asked. For
// the end-to-end tests only.
func (s *Store) DuelAnswerKey(ctx context.Context, user uuid.UUID) (string, error) {
	var answer string
	err := s.pool.QueryRow(ctx, `select q_answer from duels where user_id = $1 and state = 'active'`, user).Scan(&answer)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	return answer, err
}

// SetFighterEnergy sets a fighter's energy outright. For the tests only.
func (s *Store) SetFighterEnergy(ctx context.Context, user uuid.UUID, energy int, now time.Time) error {
	_, err := s.pool.Exec(ctx, `update fighters set energy = $2, energy_at = $3 where user_id = $1`, user, energy, now)
	return err
}

// SetDuelHP sets the health in a learner's duel under way. Tests only: it is
// how a browser test gets a learner into trouble without losing on purpose.
func (s *Store) SetDuelHP(ctx context.Context, user uuid.UUID, hp int) error {
	tag, err := s.pool.Exec(ctx, `update duels set hp = least(hp_max, greatest(1, $2)) where user_id = $1 and state = 'active'`,
		user, hp)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrDuelOver
	}
	return err
}

// SetDuelGrammar puts a grammar question from the bank on a learner's duel
// under way, with a minute to answer it. Tests only: a browser test cannot
// wait for the dice to ask one.
func (s *Store) SetDuelGrammar(ctx context.Context, user uuid.UUID) error {
	return s.inTx(ctx, func(tx pgx.Tx) error {
		q, ok, err := duelGrammar(ctx, tx, []string{"A1", "A2", "B1", "B2"}, nil, rand.New(rand.NewSource(time.Now().UnixNano())))
		if err != nil || !ok {
			return errors.Join(err, errors.New("the bank has no grammar questions"))
		}
		raw, err := json.Marshal(q)
		if err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `
			update duels set question = $2, q_word = $3, q_answer = $4, q_block = false,
			       issued_at = now(), deadline = now() + interval '60 seconds', asked = array_append(asked, $3)
			where user_id = $1 and state = 'active'`, user, raw, q.Word, q.Answer)
		if err == nil && tag.RowsAffected() == 0 {
			return ErrDuelOver
		}
		return err
	})
}

// SetFighterFloor opens the tower up to a floor. Tests only: a browser test
// of the second chapter cannot climb fifteen floors first.
func (s *Store) SetFighterFloor(ctx context.Context, user uuid.UUID, floor int) error {
	tag, err := s.pool.Exec(ctx, `update fighters set floor = least($2::int, $3::int) where user_id = $1`,
		user, max(1, floor), len(arena.Tower))
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNoFighter
	}
	return err
}

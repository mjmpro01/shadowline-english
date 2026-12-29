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

// The question bank's tests, as a learner takes them. The content is seeded
// from the repository (db/seed_bank.go); the marking is the bank package's.

// ActBankTest is a full test finished: the day's first counts toward the goal.
const ActBankTest = "bank_test"

// FromTest is a mistake made in one of the bank's tests.
const FromTest = "test"

// MistakeBank is a bank question answered wrong: asked again, as it was.
const MistakeBank = "bank"

// ErrUnknownAnswer is a sheet that answers a question the test does not have.
var ErrUnknownAnswer = errors.New("the sheet answers a question that is not in the test")

// ErrBadHalf is a half asked of a test that cannot be taken in halves, or a
// half that is not listening or reading.
var ErrBadHalf = errors.New("only a full TOEIC test is taken in halves: listening or reading")

// BankTestCard is a test in the list, with how this learner has done on it.
type BankTestCard struct {
	ID       string `json:"id"`
	Level    string `json:"level"`
	Title    string `json:"title"`
	Minutes  int    `json:"minutes"`
	Attempts int    `json:"attempts"`
	// Best is the learner's best total, or nil before a first attempt. For a
	// full TOEIC test it counts the whole test only, not a half taken alone.
	Best *int `json:"best"`
	// Form is a TOEIC test's ("full" or empty for a mini test).
	Form string `json:"form,omitempty"`
	// A full test's best listening and reading estimates, from the whole test
	// or a half taken alone; nil before one.
	BestListening *int `json:"bestListening,omitempty"`
	BestReading   *int `json:"bestReading,omitempty"`
}

// BankTests is every test, in level order, with the learner's results.
func (s *Store) BankTests(ctx context.Context, user uuid.UUID) ([]BankTestCard, error) {
	rows, err := s.pool.Query(ctx, `
		select t.id, t.level, t.title, t.minutes, coalesce(t.sections->>'form', ''),
		       (select count(*)::int from bank_attempts a where a.user_id = $1 and a.test_id = t.id),
		       (select max(a.total) from bank_attempts a where a.user_id = $1 and a.test_id = t.id
		          and coalesce(a.marked->'score'->>'half', '') = ''),
		       (select max(nullif((a.marked->'score'->>'listening')::int, 0)) from bank_attempts a
		          where a.user_id = $1 and a.test_id = t.id and t.sections->>'form' = 'full'),
		       (select max(nullif((a.marked->'score'->>'reading')::int, 0)) from bank_attempts a
		          where a.user_id = $1 and a.test_id = t.id and t.sections->>'form' = 'full')
		from bank_tests t order by t.level, t.position`, user)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []BankTestCard{}
	for rows.Next() {
		var c BankTestCard
		if err := rows.Scan(&c.ID, &c.Level, &c.Title, &c.Minutes, &c.Form, &c.Attempts, &c.Best,
			&c.BestListening, &c.BestReading); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// BankQuestion is a question as it is asked: no answer, no explanation.
type BankQuestion struct {
	ID      string   `json:"id"`
	Kind    string   `json:"kind"`
	Q       string   `json:"q"`
	Options []string `json:"options"`
}

// BankGV is a grammar or vocabulary item as it is asked.
type BankGV struct {
	ID      string   `json:"id"`
	Skill   string   `json:"skill"`
	Tag     string   `json:"tag"`
	Stem    string   `json:"stem"`
	Options []string `json:"options"`
}

// BankPassage is a reading passage, or a listening script, as it is asked.
// A script's words are sent only while its audio is still being made, for the
// browser to read it aloud instead; with audio, the learner hears it.
type BankPassage struct {
	ID        string         `json:"id"`
	Title     string         `json:"title"`
	Kind      string         `json:"kind,omitempty"`
	Text      string         `json:"text,omitempty"`
	ClipID    *uuid.UUID     `json:"clipId,omitempty"`
	Lines     []bank.Line    `json:"lines,omitempty"`
	Questions []BankQuestion `json:"questions"`
}

// BankSpeaking is a speaking item: what to say, or what to answer. An answer's
// keywords go with it, for the browser to count the ones it hears.
type BankSpeaking struct {
	ID       string   `json:"id"`
	Mode     string   `json:"mode"`
	Text     string   `json:"text"`
	Vi       string   `json:"vi"`
	Keywords []string `json:"keywords,omitempty"`
}

// BankTest is a test to take: a level's in its four sections, or a TOEIC
// mini test in its parts.
type BankTest struct {
	ID        string         `json:"id"`
	Level     string         `json:"level"`
	Title     string         `json:"title"`
	Minutes   int            `json:"minutes"`
	Form      string         `json:"form,omitempty"`
	GV        []BankGV       `json:"gv"`
	Reading   BankPassage    `json:"reading"`
	Listening BankPassage    `json:"listening"`
	Speaking  []BankSpeaking `json:"speaking"`
	Parts     []BankPart     `json:"parts,omitempty"`
}

// BankPart is one part of a TOEIC mini test.
type BankPart struct {
	Part      int             `json:"part"`
	Listening bool            `json:"listening"`
	Items     []BankToeicItem `json:"items"`
}

// BankToeicItem is a TOEIC item as it is asked. What is heard is not shown:
// a part 1 or 2 item's options are only their letters, and a script's words
// are sent only while its audio is still being made, for the browser to read
// them aloud instead.
type BankToeicItem struct {
	ID        string         `json:"id"`
	Type      string         `json:"type"`
	Part      int            `json:"part"`
	Title     string         `json:"title,omitempty"`
	Kind      string         `json:"kind,omitempty"`
	Text      string         `json:"text,omitempty"`
	Texts     []bank.Passage `json:"texts,omitempty"`
	Stem      string         `json:"stem,omitempty"`
	Image     string         `json:"image,omitempty"`
	Scene     string         `json:"scene,omitempty"`
	Options   []string       `json:"options,omitempty"`
	ClipID    *uuid.UUID     `json:"clipId,omitempty"`
	Lines     []bank.Line    `json:"lines,omitempty"`
	Questions []BankQuestion `json:"questions,omitempty"`
}

var letters = []string{"A", "B", "C", "D"}

// bankClips is the recordings made of items so far.
func (s *Store) bankClips(ctx context.Context, items []string) (map[string]uuid.UUID, error) {
	clips := map[string]uuid.UUID{}
	rows, err := s.pool.Query(ctx, `select item_id, clip_id from bank_audio where item_id = any($1)`, items)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var clip uuid.UUID
		if err := rows.Scan(&id, &clip); err != nil {
			return nil, err
		}
		clips[id] = clip
	}
	return clips, rows.Err()
}

// toeicAsked is an item as it is asked.
func toeicAsked(it bank.Item, listening bool, clips map[string]uuid.UUID) BankToeicItem {
	a := BankToeicItem{ID: it.ID, Type: it.Type, Part: it.Part, Title: it.Title, Kind: it.Kind,
		Questions: asked(it.Questions)}
	switch it.Type {
	case bank.TypeP1:
		a.Image, a.Scene, a.Options = it.Image, it.Scene, letters[:len(it.Options)]
	case bank.TypeP2:
		a.Options = letters[:len(it.Options)]
	case bank.TypeGV:
		a.Stem, a.Options = it.Stem, it.Options
	case bank.TypeReading, bank.TypeP6:
		a.Text, a.Texts = it.Text, it.Texts
	}
	if listening {
		if clip, ok := clips[it.ID]; ok {
			a.ClipID = &clip
		} else {
			a.Lines = it.Lines
		}
	}
	return a
}

// toeicToTake is a TOEIC mini test's parts as they are asked.
func (s *Store) toeicToTake(ctx context.Context, t bank.Test, items map[string]bank.Item) ([]BankPart, error) {
	clips, err := s.bankClips(ctx, t.ItemIDs())
	if err != nil {
		return nil, err
	}
	var out []BankPart
	for _, spec := range bank.PartsOf(t) {
		part := BankPart{Part: spec.Part, Listening: spec.Listening}
		for _, id := range t.Parts[strconv.Itoa(spec.Part)] {
			part.Items = append(part.Items, toeicAsked(items[id], spec.Listening, clips))
		}
		out = append(out, part)
	}
	return out, nil
}

// bankQuerier is the pool or a transaction: what loadBankTest reads with.
type bankQuerier interface {
	QueryRow(context.Context, string, ...any) pgx.Row
	Query(context.Context, string, ...any) (pgx.Rows, error)
}

// loadBankTest reads a test and every item it uses.
func loadBankTest(ctx context.Context, q bankQuerier, id string) (bank.Test, string, map[string]bank.Item, error) {
	var t bank.Test
	var level string
	var raw []byte
	if err := q.QueryRow(ctx, `select level, sections from bank_tests where id = $1`, id).Scan(&level, &raw); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return t, "", nil, ErrNotFound
		}
		return t, "", nil, err
	}
	if err := json.Unmarshal(raw, &t); err != nil {
		return t, "", nil, err
	}
	rows, err := q.Query(ctx, `select content from bank_items where id = any($1)`, t.ItemIDs())
	if err != nil {
		return t, "", nil, err
	}
	defer rows.Close()
	items := map[string]bank.Item{}
	for rows.Next() {
		var c []byte
		if err := rows.Scan(&c); err != nil {
			return t, "", nil, err
		}
		var it bank.Item
		if err := json.Unmarshal(c, &it); err != nil {
			return t, "", nil, err
		}
		items[it.ID] = it
	}
	return t, level, items, rows.Err()
}

func asked(qs []bank.Question) []BankQuestion {
	out := make([]BankQuestion, len(qs))
	for i, q := range qs {
		out[i] = BankQuestion{ID: q.ID, Kind: q.Kind, Q: q.Q, Options: q.Options}
	}
	return out
}

// BankTestToTake is a test as the learner sees it before answering.
func (s *Store) BankTestToTake(ctx context.Context, id string) (BankTest, error) {
	t, level, items, err := loadBankTest(ctx, s.pool, id)
	if err != nil {
		return BankTest{}, err
	}
	var title string
	var minutes int
	if err := s.pool.QueryRow(ctx, `select title, minutes from bank_tests where id = $1`, id).Scan(&title, &minutes); err != nil {
		return BankTest{}, err
	}
	out := BankTest{ID: id, Level: level, Title: title, Minutes: minutes, Form: t.Form}
	if t.IsTOEIC() {
		out.Parts, err = s.toeicToTake(ctx, t, items)
		return out, err
	}
	for _, gid := range t.GV {
		it := items[gid]
		out.GV = append(out.GV, BankGV{ID: it.ID, Skill: it.Skill, Tag: it.Tag, Stem: it.Stem, Options: it.Options})
	}
	r := items[t.Reading]
	out.Reading = BankPassage{ID: r.ID, Title: r.Title, Kind: r.Kind, Text: r.Text, Questions: asked(r.Questions)}
	l := items[t.Listening]
	out.Listening = BankPassage{ID: l.ID, Title: l.Title, Questions: asked(l.Questions)}
	var clip uuid.UUID
	switch err := s.pool.QueryRow(ctx, `select clip_id from bank_audio where item_id = $1`, l.ID).Scan(&clip); {
	case err == nil:
		out.Listening.ClipID = &clip
	case errors.Is(err, pgx.ErrNoRows):
		out.Listening.Lines = l.Lines
	default:
		return BankTest{}, err
	}
	for _, sid := range t.Speaking {
		it := items[sid]
		out.Speaking = append(out.Speaking, BankSpeaking{ID: it.ID, Mode: it.Mode, Text: it.Text, Vi: it.Vi, Keywords: it.Keywords})
	}
	return out, nil
}

// BankAnswerKey is every answer of a test, by question id: for the end-to-end
// tests only.
func (s *Store) BankAnswerKey(ctx context.Context, id string) (map[string]int, error) {
	t, _, items, err := loadBankTest(ctx, s.pool, id)
	if err != nil {
		return nil, err
	}
	key := map[string]int{}
	for _, q := range bank.AskedIn(t, items) {
		key[q.ID] = q.Answer
	}
	return key, nil
}

// BankResult is a finished test: marked, with every item in full — answers,
// explanations, the listening script — to look back over.
type BankResult struct {
	AttemptID int64       `json:"attemptId"`
	TestID    string      `json:"testId"`
	Level     string      `json:"level"`
	Marked    bank.Marked `json:"marked"`
	Sheet     bank.Sheet  `json:"sheet"`
	Items     []bank.Item `json:"items"`
	// First is the day's first test finished: the one that counts toward the
	// goal. False for a second finish of the same attempt.
	First bool `json:"first"`
}

func resultItems(t bank.Test, items map[string]bank.Item, half string) []bank.Item {
	ids := t.ItemIDs()
	out := make([]bank.Item, 0, len(ids))
	specs := bank.PartsOf(t)
	for _, id := range ids {
		it := items[id]
		if t.IsTOEIC() && !bank.InHalf(specs[it.Part-1], half) {
			continue
		}
		out = append(out, it)
	}
	return out
}

// bankMistake is a sentence answered wrong, for Ôn lỗi sai.
func bankMistake(it bank.Item) NewMistake {
	return NewMistake{Kind: MistakeBank, Item: it.ID, Source: FromTest, Detail: MistakeDetail{
		Prompt: it.Stem, Options: it.Options, Answer: it.Options[it.Answer], Explain: it.Explain,
	}}
}

// FinishBankTest marks a learner's sheet, keeps the attempt, and remembers the
// grammar and vocabulary items answered wrong for Ôn lỗi sai. The key the
// browser made when the test started makes finishing twice one attempt: the
// second call is answered with the first's result.
func (s *Store) FinishBankTest(ctx context.Context, user uuid.UUID, testID string, key uuid.UUID,
	startedAt *time.Time, sheet bank.Sheet, now time.Time) (BankResult, error) {
	out := BankResult{TestID: testID}
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		t, level, items, err := loadBankTest(ctx, tx, testID)
		if err != nil {
			return err
		}
		out.Level = level
		if sheet.Half != "" && (!t.IsFull() || (sheet.Half != bank.HalfListening && sheet.Half != bank.HalfReading)) {
			return ErrBadHalf
		}
		// A half taken alone answers only its own parts.
		known := map[string]bool{}
		for _, q := range bank.AskedIn(t, items) {
			if !t.IsTOEIC() || bank.InHalf(bank.PartsOf(t)[q.Part-1], sheet.Half) {
				known[q.ID] = true
			}
		}
		for id := range sheet.Answers {
			if !known[id] {
				return ErrUnknownAnswer
			}
		}
		spoken := map[string]bank.Spoken{}
		for _, id := range t.Speaking {
			if got, ok := sheet.Spoken[id]; ok {
				spoken[id] = got
			}
		}
		sheet.Spoken = spoken
		if sheet.Answers == nil {
			sheet.Answers = map[string]int{}
		}
		out.Sheet = sheet
		out.Marked = bank.Mark(t, items, sheet)
		out.Items = resultItems(t, items, sheet.Half)

		answers, _ := json.Marshal(sheet)
		marked, _ := json.Marshal(out.Marked)
		_, start, end := VietnamDay(now)
		if err := tx.QueryRow(ctx, `
			select not exists (select 1 from learning_events
			  where user_id = $1 and kind = $2 and at >= $3 and at < $4)`,
			user, ActBankTest, start, end).Scan(&out.First); err != nil {
			return err
		}
		err = tx.QueryRow(ctx, `
			insert into bank_attempts (user_id, test_id, attempt_key, started_at, finished_at, answers, marked, total)
			values ($1, $2, $3, $4, $5, $6, $7, $8)
			on conflict (user_id, attempt_key) do nothing
			returning id`, user, testID, key, startedAt, now, answers, marked, out.Marked.Total).Scan(&out.AttemptID)
		if errors.Is(err, pgx.ErrNoRows) {
			// Finished already: the first finish's result stands.
			out.First = false
			var storedSheet, storedMarked []byte
			if err := tx.QueryRow(ctx, `
				select id, answers, marked from bank_attempts where user_id = $1 and attempt_key = $2`,
				user, key).Scan(&out.AttemptID, &storedSheet, &storedMarked); err != nil {
				return err
			}
			if err := json.Unmarshal(storedSheet, &out.Sheet); err != nil {
				return err
			}
			return json.Unmarshal(storedMarked, &out.Marked)
		}
		if err != nil {
			return err
		}
		var wrong []NewMistake
		for _, id := range out.Marked.Wrong {
			wrong = append(wrong, bankMistake(items[id]))
		}
		return recordMistakes(ctx, tx, user, wrong, now)
	})
	return out, err
}

// BankAttempt is one of a learner's attempts, looked back over.
func (s *Store) BankAttempt(ctx context.Context, user uuid.UUID, id int64) (BankResult, error) {
	out := BankResult{AttemptID: id}
	var sheet, marked []byte
	err := s.pool.QueryRow(ctx, `
		select test_id, answers, marked from bank_attempts where id = $1 and user_id = $2`, id, user).
		Scan(&out.TestID, &sheet, &marked)
	if errors.Is(err, pgx.ErrNoRows) {
		return out, ErrNotFound
	}
	if err != nil {
		return out, err
	}
	if err := json.Unmarshal(sheet, &out.Sheet); err != nil {
		return out, err
	}
	if err := json.Unmarshal(marked, &out.Marked); err != nil {
		return out, err
	}
	t, level, items, err := loadBankTest(ctx, s.pool, out.TestID)
	if err != nil {
		return out, err
	}
	out.Level = level
	out.Items = resultItems(t, items, out.Sheet.Half)
	return out, nil
}

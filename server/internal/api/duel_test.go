package api_test

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/shadowline/server/internal/arena"
	"github.com/shadowline/server/internal/store"
)

// Word duels against the tower: the answer stays on the server, right answers
// hit, wrong ones are hit, a win pays once and opens the next floor.

type duelJSON struct {
	ID       int64  `json:"id"`
	Floor    int    `json:"floor"`
	State    string `json:"state"`
	HP       int    `json:"hp"`
	OppHP    int    `json:"oppHp"`
	Rage     int    `json:"rage"`
	Turn     int    `json:"turn"`
	Block    bool   `json:"block"`
	Question *struct {
		Kind    string   `json:"kind"`
		Prompt  string   `json:"prompt"`
		Options []string `json:"options"`
	} `json:"question"`
	Coins       int      `json:"coins"`
	XP          int      `json:"xp"`
	FirstClear  bool     `json:"firstClear"`
	Words       []string `json:"words"`
	Kind        string   `json:"kind"`
	RatingDelta int      `json:"ratingDelta"`
	Bonus       int      `json:"bonus"`
	Skill       string   `json:"skill"`
	Shield      int      `json:"shield"`
	Focus       int      `json:"focus"`
	Seconds     int      `json:"seconds"`
	HPMax       int      `json:"hpMax"`
	// The ultimate.
	UltimateReady bool `json:"ultimateReady"`
	UltimateUsed  bool `json:"ultimateUsed"`
	Opponent      struct {
		ID        string `json:"id"`
		Chapter   int    `json:"chapter"`
		Character struct {
			ID string `json:"id"`
		} `json:"character"`
		Atk    int  `json:"atk"`
		Rating int  `json:"rating"`
		Bot    bool `json:"bot"`
		Name   struct {
			Vi string `json:"vi"`
		} `json:"name"`
	} `json:"opponent"`
}

type duelTurnJSON struct {
	Right     bool   `json:"right"`
	Late      bool   `json:"late"`
	Move      string `json:"move"`
	Dealt     int    `json:"dealt"`
	Taken     int    `json:"taken"`
	Answer    string `json:"answer"`
	Skill     string `json:"skill"`
	Healed    int    `json:"healed"`
	Focus     int    `json:"focus"`
	Countered bool   `json:"countered"`
	Speed     int    `json:"speed"`
	Wasted    bool   `json:"wasted"`
	Explain   string `json:"explain"`
	Entry     struct {
		Word string `json:"word"`
	} `json:"entry"`
}

type towerJSON struct {
	Floors []struct {
		Floor   int  `json:"floor"`
		Chapter int  `json:"chapter"`
		Locked  bool `json:"locked"`
		Cleared bool `json:"cleared"`
	} `json:"floors"`
	Energy     int    `json:"energy"`
	Level      int    `json:"level"`
	XP         int    `json:"xp"`
	ActiveDuel *int64 `json:"activeDuel"`
}

func (h *harness) fighter(t *testing.T, email string) (*client, uuid.UUID) {
	t.Helper()
	c := h.login(email)
	expectStatus(t, c.json("POST", "/api/arena/fighter", beggar), http.StatusOK)
	return c, h.userID(t, email)
}

func (h *harness) startDuel(t *testing.T, c *client, floor int) duelJSON {
	t.Helper()
	return expect[struct {
		Duel duelJSON `json:"duel"`
	}](t, c.json("POST", "/api/arena/duel/start", map[string]any{"floor": floor}), http.StatusOK).Duel
}

func (h *harness) answer(t *testing.T, c *client, d duelJSON, answer string) (duelTurnJSON, duelJSON) {
	t.Helper()
	got := expect[struct {
		Turn duelTurnJSON `json:"turn"`
		Duel duelJSON     `json:"duel"`
	}](t, c.json("POST", "/api/arena/duel/answer", map[string]any{"id": d.ID, "turn": d.Turn, "answer": answer}), http.StatusOK)
	return got.Turn, got.Duel
}

func (h *harness) key(t *testing.T, user uuid.UUID) string {
	t.Helper()
	k, err := h.store.DuelAnswerKey(context.Background(), user)
	if err != nil {
		t.Fatal(err)
	}
	return k
}

func TestADuelIsRefusedWhenItCannotBe(t *testing.T) {
	h := newHarness(t)
	nobody := h.login("nobody@example.com")
	expectCode(t, nobody.json("POST", "/api/arena/duel/start", map[string]any{"floor": 1}), http.StatusConflict, "arena.noFighter")
	c, id := h.fighter(t, "fighter@example.com")
	expectCode(t, c.json("POST", "/api/arena/duel/start", map[string]any{"floor": 2}), http.StatusConflict, "duel.locked")
	expectStatus(t, c.json("POST", "/api/arena/duel/start", map[string]any{"floor": 99}), http.StatusNotFound)
	if err := h.store.SetFighterEnergy(context.Background(), id, 0, time.Now()); err != nil {
		t.Fatal(err)
	}
	expectCode(t, c.json("POST", "/api/arena/duel/start", map[string]any{"floor": 1}), http.StatusConflict, "duel.noEnergy")
	// Practice gives energy back: ten points, one duel.
	h.learn(t, id, store.ActTake, 5, time.Now())
	if tower := expect[towerJSON](t, c.json("GET", "/api/arena/tower", nil), http.StatusOK); tower.Energy != 1 {
		t.Fatalf("energy from practice: %+v", tower)
	}
}

func TestRightAnswersWinTheFloorAndPayOnce(t *testing.T) {
	h := newHarness(t)
	c, id := h.fighter(t, "winner@example.com")
	before := h.coins(t, id)
	d := h.startDuel(t, c, 1)
	if d.Question == nil || d.Turn != 1 || d.State != "active" || d.HP == 0 || d.OppHP != arena.Tower[0].HP {
		t.Fatalf("a new duel: %+v", d)
	}
	// Starting again is the same duel, not a second one.
	if again := h.startDuel(t, c, 1); again.ID != d.ID {
		t.Fatalf("a second duel: %+v", again)
	}
	// The question goes without its answer: what is right is decided here.
	resp := c.json("GET", "/api/arena/duel", nil)
	var raw struct {
		Duel struct {
			Question map[string]any `json:"question"`
		} `json:"duel"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&raw); err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if _, ok := raw.Duel.Question["answer"]; ok || len(raw.Duel.Question) == 0 {
		t.Fatalf("the question as sent: %v", raw.Duel.Question)
	}

	for range 40 {
		var turn duelTurnJSON
		turn, d = h.answer(t, c, d, h.key(t, id))
		if !turn.Right || turn.Dealt == 0 || turn.Taken != 0 {
			t.Fatalf("a right answer: %+v", turn)
		}
		if d.State != "active" {
			break
		}
	}
	o := arena.Tower[0]
	if d.State != "won" || !d.FirstClear || d.Coins != 2*o.Coins || d.XP != o.XP || d.Question != nil || len(d.Words) == 0 {
		t.Fatalf("won: %+v", d)
	}
	if got := h.coins(t, id); got != before+2*o.Coins {
		t.Fatalf("coins %d, want %d", got, before+2*o.Coins)
	}
	tower := expect[towerJSON](t, c.json("GET", "/api/arena/tower", nil), http.StatusOK)
	if !tower.Floors[0].Cleared || tower.Floors[1].Locked || !tower.Floors[2].Locked || tower.XP != o.XP || tower.Energy != arena.EnergyMax-1 || tower.ActiveDuel != nil {
		t.Fatalf("the tower after: %+v", tower)
	}
	// The second time it falls, it pays its plain price.
	d = h.startDuel(t, c, 1)
	for d.State == "active" {
		_, d = h.answer(t, c, d, h.key(t, id))
	}
	if d.FirstClear || d.Coins != o.Coins {
		t.Fatalf("again: %+v", d)
	}
}

func TestWrongAnswersLoseAndCostNothingMore(t *testing.T) {
	h := newHarness(t)
	c, id := h.fighter(t, "loser@example.com")
	before := h.coins(t, id)
	d := h.startDuel(t, c, 1)
	for range 60 {
		var turn duelTurnJSON
		turn, d = h.answer(t, c, d, "certainly not this")
		if turn.Right || turn.Taken == 0 || turn.Answer == "" {
			t.Fatalf("a wrong answer: %+v", turn)
		}
		if d.State != "active" {
			break
		}
	}
	if d.State != "lost" || d.HP != 0 || d.Coins != 0 {
		t.Fatalf("lost: %+v", d)
	}
	if got := h.coins(t, id); got != before {
		t.Fatalf("coins %d, want %d", got, before)
	}
	if tower := expect[towerJSON](t, c.json("GET", "/api/arena/tower", nil), http.StatusOK); !tower.Floors[1].Locked {
		t.Fatal("a loss opened the next floor")
	}
}

func TestALateAnswerIsWrongAndATurnIsPlayedOnce(t *testing.T) {
	h := newHarness(t)
	c, id := h.fighter(t, "late@example.com")
	d := h.startDuel(t, c, 1)
	ctx := context.Background()

	// Two answers to one turn at once: one is played.
	var wg sync.WaitGroup
	statuses := make(chan int, 2)
	for range 2 {
		wg.Go(func() {
			resp := c.json("POST", "/api/arena/duel/answer", map[string]any{"id": d.ID, "turn": d.Turn, "answer": "x"})
			resp.Body.Close()
			statuses <- resp.StatusCode
		})
	}
	wg.Wait()
	close(statuses)
	got := map[int]int{}
	for s := range statuses {
		got[s]++
	}
	if got[http.StatusOK] != 1 || got[http.StatusConflict] != 1 {
		t.Fatalf("statuses: %v", got)
	}
	d = expect[struct {
		Duel duelJSON `json:"duel"`
	}](t, c.json("GET", "/api/arena/duel", nil), http.StatusOK).Duel
	if d.Turn != 2 {
		t.Fatalf("turn %d", d.Turn)
	}

	if _, err := h.pool.Exec(ctx, `update duels set deadline = now() - interval '10 seconds' where user_id = $1`, id); err != nil {
		t.Fatal(err)
	}
	turn, _ := h.answer(t, c, d, h.key(t, id))
	if !turn.Late || turn.Right || turn.Move != arena.MoveHit {
		t.Fatalf("late: %+v", turn)
	}
}

// A full rage fires the skill by itself on the next right answer; a wrong
// answer in between costs none of it.
func TestASpecialLandsByItselfWhenRageIsFull(t *testing.T) {
	h := newHarness(t)
	c, id := h.fighter(t, "special@example.com")
	d := h.startDuel(t, c, 1)
	if _, err := h.pool.Exec(context.Background(), `update duels set rage = 100 where user_id = $1`, id); err != nil {
		t.Fatal(err)
	}
	type answered struct {
		Turn duelTurnJSON `json:"turn"`
		Duel duelJSON     `json:"duel"`
	}
	missed := expect[answered](t, c.json("POST", "/api/arena/duel/answer",
		map[string]any{"id": d.ID, "turn": d.Turn, "answer": "surely not this"}), http.StatusOK)
	if missed.Turn.Move == arena.MoveSpecial || missed.Duel.Rage != 100 {
		t.Fatalf("a wrong answer: %+v", missed)
	}
	d = missed.Duel
	if d.Block {
		// The big attack is blocked first; the skill waits for the turn after.
		blocked := expect[answered](t, c.json("POST", "/api/arena/duel/answer",
			map[string]any{"id": d.ID, "turn": d.Turn, "answer": h.key(t, id)}), http.StatusOK)
		if blocked.Turn.Move != arena.MoveBlock || blocked.Duel.Rage != 100 {
			t.Fatalf("a block: %+v", blocked)
		}
		d = blocked.Duel
	}
	got := expect[answered](t, c.json("POST", "/api/arena/duel/answer",
		map[string]any{"id": d.ID, "turn": d.Turn, "answer": h.key(t, id)}), http.StatusOK)
	if got.Turn.Move != arena.MoveSpecial || got.Duel.Rage != 0 || got.Turn.Dealt < 3*4-1 {
		t.Fatalf("special: %+v", got)
	}
}

func TestASkillIsTheCharactersOwn(t *testing.T) {
	h := newHarness(t)
	c, id := h.fighter(t, "skills@example.com")
	expectStatus(t, c.json("POST", "/api/test/coins", map[string]any{"coins": 350}), http.StatusNoContent)
	expectStatus(t, c.json("POST", "/api/arena/characters/buy", map[string]any{"character": "herb_girl"}), http.StatusOK)
	expectStatus(t, c.json("POST", "/api/arena/characters/select", map[string]any{"character": "herb_girl"}), http.StatusOK)
	special := func(d duelJSON) (duelTurnJSON, duelJSON) {
		got := expect[struct {
			Turn duelTurnJSON `json:"turn"`
			Duel duelJSON     `json:"duel"`
		}](t, c.json("POST", "/api/arena/duel/answer", map[string]any{"id": d.ID, "turn": d.Turn, "answer": h.key(t, id)}), http.StatusOK)
		return got.Turn, got.Duel
	}

	// The herb gatherer heals, never past full.
	d := h.startDuel(t, c, 1)
	if d.Skill != arena.SkillHeal || d.Opponent.Character.ID != "porter" {
		t.Fatalf("the duel: %+v", d)
	}
	if _, err := h.pool.Exec(context.Background(), `update duels set rage = 100, hp = 20 where user_id = $1`, id); err != nil {
		t.Fatal(err)
	}
	turn, after := special(d)
	if turn.Move != arena.MoveSpecial || turn.Skill != arena.SkillHeal || turn.Healed <= 0 || after.HP != 20+turn.Healed || after.HP > after.HPMax {
		t.Fatalf("heal: %+v %+v", turn, after)
	}
	expectStatus(t, c.json("POST", "/api/arena/duel/flee", nil), http.StatusNoContent)

	// The street kid's focus: more time on the next three questions.
	expectStatus(t, c.json("POST", "/api/arena/characters/select", map[string]any{"character": "street_kid"}), http.StatusOK)
	if _, err := h.pool.Exec(context.Background(), `update fighters set energy = 5 where user_id = $1`, id); err != nil {
		t.Fatal(err)
	}
	d = h.startDuel(t, c, 1)
	if _, err := h.pool.Exec(context.Background(), `update duels set rage = 100 where user_id = $1`, id); err != nil {
		t.Fatal(err)
	}
	turn, after = special(d)
	if turn.Skill != arena.SkillFocus || after.Focus != arena.FocusTurns-1 {
		t.Fatalf("focus: %+v %+v", turn, after)
	}
	if !after.Block && after.Question != nil && after.Question.Kind != arena.AskScramble && after.Seconds < 10-1+arena.FocusSeconds {
		t.Fatalf("no more time: %+v", after)
	}
}

func TestADuelSurvivesAReloadAndCanBeFled(t *testing.T) {
	h := newHarness(t)
	c, _ := h.fighter(t, "reload@example.com")
	d := h.startDuel(t, c, 1)
	back := expect[struct {
		Duel *duelJSON `json:"duel"`
	}](t, c.json("GET", "/api/arena/duel", nil), http.StatusOK).Duel
	if back == nil || back.ID != d.ID || back.Question == nil || back.Question.Prompt != d.Question.Prompt {
		t.Fatalf("after a reload: %+v", back)
	}
	expectStatus(t, c.json("POST", "/api/arena/duel/flee", nil), http.StatusNoContent)
	expectCode(t, c.json("POST", "/api/arena/duel/flee", nil), http.StatusConflict, "duel.over")
	if gone := expect[struct {
		Duel *duelJSON `json:"duel"`
	}](t, c.json("GET", "/api/arena/duel", nil), http.StatusOK).Duel; gone != nil {
		t.Fatalf("still there: %+v", gone)
	}
	expectCode(t, c.json("POST", "/api/arena/duel/answer", map[string]any{"id": d.ID, "turn": d.Turn, "answer": "x"}),
		http.StatusConflict, "duel.over")
}

func TestADuelReviewsTheLearnersOwnWords(t *testing.T) {
	h := newHarness(t)
	c, id := h.fighter(t, "reviewer@example.com")
	expectStatus(t, c.json("POST", "/api/vocab", map[string]any{"word": "water"}), http.StatusCreated)
	d := h.startDuel(t, c, 1)
	// With few words of their own, the first question is about one of them.
	turn, _ := h.answer(t, c, d, h.key(t, id))
	var status string
	var due time.Time
	if err := h.pool.QueryRow(context.Background(), `
		select status, due_at from vocab_words where user_id = $1 and word = 'water'`, id).Scan(&status, &due); err != nil {
		t.Fatal(err)
	}
	if !turn.Right || status != "known" || !due.After(time.Now()) {
		t.Fatalf("water after the duel: %s %v (%+v)", status, due, turn)
	}
}

func TestABossPaysABonusTheFirstTimeOnly(t *testing.T) {
	h := newHarness(t)
	c, id := h.fighter(t, "boss@example.com")
	if _, err := h.pool.Exec(context.Background(), `update fighters set floor = 5 where user_id = $1`, id); err != nil {
		t.Fatal(err)
	}
	before := h.coins(t, id)
	d := h.playOut(t, c, id, h.startDuel(t, c, 5), true)
	boss, _ := arena.Floor(5)
	if d.State != "won" || !d.FirstClear || d.Bonus != arena.BossBonus(5) || d.Coins != 2*boss.Coins {
		t.Fatalf("first win: %+v", d)
	}
	if got := h.coins(t, id); got != before+d.Coins+d.Bonus {
		t.Fatalf("coins %d, want %d", got, before+d.Coins+d.Bonus)
	}
	again := h.playOut(t, c, id, h.startDuel(t, c, 5), true)
	if again.State != "won" || again.FirstClear || again.Bonus != 0 {
		t.Fatalf("second win: %+v", again)
	}
	if arena.BossBonus(4) != 0 || arena.BossBonus(10) <= arena.BossBonus(5) || arena.BossBonus(15) <= arena.BossBonus(10) {
		t.Fatal("bonuses grow with the bosses")
	}
}

func TestALateRightAnswerIsHitBack(t *testing.T) {
	h := newHarness(t)
	c, id := h.fighter(t, "late@example.com")
	d := h.startDuel(t, c, 1)
	// Most of the time gone, though not all of it.
	if _, err := h.pool.Exec(context.Background(), `
		update duels set issued_at = now() - (deadline - issued_at) * 0.9, deadline = now() + (deadline - issued_at) * 0.1
		where user_id = $1`, id); err != nil {
		t.Fatal(err)
	}
	turn, after := h.answer(t, c, d, h.key(t, id))
	if !turn.Right || turn.Dealt == 0 || !turn.Countered || turn.Taken == 0 || after.HP != d.HP-turn.Taken || turn.Speed > 20 {
		t.Fatalf("late: %+v %+v", turn, after)
	}
}

func TestADuelAsksAboutTheWordBank(t *testing.T) {
	h := newHarness(t)
	c, id := h.fighter(t, "bank@example.com")
	ctx := context.Background()
	meanings := map[string]bool{}
	levels := map[string]string{}
	rows, err := h.pool.Query(ctx, `select word, level, meaning_vi from wordbank`)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var w, l, m string
		if err := rows.Scan(&w, &l, &m); err != nil {
			t.Fatal(err)
		}
		levels[w], meanings[m] = l, true
	}
	rows.Close()

	// Floor one: everyday words, their Vietnamese meanings on offer. Each
	// question's kind is drawn at random and a duel on floor one can be won in
	// three or four, so more than one duel is played (within the five energy a
	// new fighter has) until a meaning or cloze question has come up.
	kinds := map[string]bool{}
	for duel := 0; duel < 5 && !kinds["meaning"] && !kinds["cloze"]; duel++ {
		d := h.startDuel(t, c, 1)
		for i := 0; i < 12 && d.State == "active"; i++ {
			var word string
			if err := h.pool.QueryRow(ctx, `select q_word from duels where id = $1`, d.ID).Scan(&word); err != nil {
				t.Fatal(err)
			}
			if levels[word] != "A1" {
				t.Fatalf("floor 1 asked about %q (%q)", word, levels[word])
			}
			kinds[d.Question.Kind] = true
			if d.Question.Kind == "meaning" {
				for _, o := range d.Question.Options {
					if !meanings[o] {
						t.Fatalf("%q is not a meaning from the word bank", o)
					}
				}
			}
			if d.Question.Kind == "cloze" && !strings.Contains(d.Question.Prompt, arena.Gap) {
				t.Fatalf("cloze: %+v", d.Question)
			}
			turn, next := h.answer(t, c, d, h.key(t, id))
			if !turn.Right {
				t.Fatalf("the key was wrong: %+v", turn)
			}
			d = next
		}
	}
	if !kinds["meaning"] && !kinds["cloze"] {
		t.Errorf("kinds asked: %v", kinds)
	}
}

// In trouble, the ultimate fires by itself on the next right answer, once a
// duel; a wrong answer before it keeps it ready.
func TestTheUltimateLandsByItselfOnceADuelWhenTheLearnerIsInTrouble(t *testing.T) {
	h := newHarness(t)
	c, id := h.fighter(t, "ultimate@example.com")
	d := h.startDuel(t, c, 1)
	if d.UltimateReady {
		t.Fatalf("ready at full health: %+v", d)
	}
	type answered struct {
		Turn duelTurnJSON `json:"turn"`
		Duel duelJSON     `json:"duel"`
	}
	// Asking for it when it is not ready does nothing.
	first := expect[answered](t, c.json("POST", "/api/arena/duel/answer",
		map[string]any{"id": d.ID, "turn": d.Turn, "answer": h.key(t, id), "ultimate": true}), http.StatusOK)
	if first.Turn.Move == "ultimate" || first.Duel.UltimateUsed {
		t.Fatalf("an ultimate not ready: %+v", first)
	}

	// In trouble: a quarter of their health left.
	expectStatus(t, c.json("POST", "/api/test/arena/duel/hp", map[string]any{"hp": d.HPMax / 4}), http.StatusNoContent)
	d = expect[struct {
		Duel duelJSON `json:"duel"`
	}](t, c.json("GET", "/api/arena/duel", nil), http.StatusOK).Duel
	if !d.UltimateReady || d.UltimateUsed {
		t.Fatalf("not ready in trouble: %+v", d)
	}
	missed := expect[answered](t, c.json("POST", "/api/arena/duel/answer",
		map[string]any{"id": d.ID, "turn": d.Turn, "answer": "surely not this"}), http.StatusOK)
	if missed.Turn.Wasted || missed.Turn.Move == "ultimate" || missed.Duel.UltimateUsed {
		t.Fatalf("spent on a wrong answer: %+v", missed)
	}
	d = missed.Duel
	if d.State != "active" || !d.UltimateReady {
		t.Skipf("knocked out by the miss: %+v", d)
	}
	before := d.OppHP
	got := expect[answered](t, c.json("POST", "/api/arena/duel/answer",
		map[string]any{"id": d.ID, "turn": d.Turn, "answer": h.key(t, id)}), http.StatusOK)
	if got.Turn.Move != "ultimate" || got.Turn.Skill != "crit" || got.Turn.Dealt < 10 {
		t.Fatalf("the ultimate: %+v", got.Turn)
	}
	if got.Duel.OppHP != max(0, before-got.Turn.Dealt) || !got.Duel.UltimateUsed || got.Duel.UltimateReady {
		t.Fatalf("after: %+v", got.Duel)
	}
	if got.Duel.State == "active" {
		next := expect[answered](t, c.json("POST", "/api/arena/duel/answer",
			map[string]any{"id": got.Duel.ID, "turn": got.Duel.Turn, "answer": h.key(t, id)}), http.StatusOK)
		if next.Turn.Move == "ultimate" {
			t.Fatalf("a second ultimate: %+v", next.Turn)
		}
	}
}

func TestTheSecondChapterOpensAboveTheFirst(t *testing.T) {
	h := newHarness(t)
	c, id := h.fighter(t, "climber@example.com")
	ctx := context.Background()
	tower := expect[towerJSON](t, c.json("GET", "/api/arena/tower", nil), http.StatusOK)
	if len(tower.Floors) != 30 || tower.Floors[15].Chapter != 2 || !tower.Floors[15].Locked {
		t.Fatalf("thirty floors, the second fifteen locked: %+v", tower.Floors[14:17])
	}
	expectCode(t, c.json("POST", "/api/arena/duel/start", map[string]any{"floor": 16}), http.StatusConflict, "duel.locked")

	// Past floor 15: the second chapter, its words a level up.
	expectStatus(t, c.json("POST", "/api/test/arena/floor", map[string]any{"floor": 16}), http.StatusNoContent)
	tower = expect[towerJSON](t, c.json("GET", "/api/arena/tower", nil), http.StatusOK)
	if tower.Floors[15].Locked || !tower.Floors[16].Locked {
		t.Fatalf("floor 16 open, 17 not: %+v", tower.Floors[15:17])
	}
	d := h.startDuel(t, c, 16)
	if d.Floor != 16 || d.Opponent.Chapter != 2 || d.Opponent.ID != "forest_archer@2" {
		t.Fatalf("floor 16: %+v", d)
	}
	var level string
	// The question is about a word, or one of the bank's grammar questions.
	if err := h.pool.QueryRow(ctx, `select coalesce(w.level, b.level) from duels d
		left join wordbank w on w.word = d.q_word left join bank_items b on b.id = d.q_word
		where d.user_id = $1 and d.state = 'active'`, id).Scan(&level); err != nil {
		t.Fatal(err)
	}
	if level != "B2" {
		t.Fatalf("floor 16 asked an %s word", level)
	}
}

// From floor 3, some questions are the bank's grammar at the floor's level:
// a sentence with a gap and four options, a little more time, and a wrong one
// shows the sentence filled in and why, and goes to the review as itself.
func TestADuelAsksTheBanksGrammar(t *testing.T) {
	h := newHarness(t)
	c, id := h.fighter(t, "grammar-duel@example.com")
	ctx := context.Background()
	expectStatus(t, c.json("POST", "/api/test/arena/floor", map[string]any{"floor": 10}), http.StatusNoContent)

	var missed string
	for duel := 0; duel < 5 && missed == ""; duel++ {
		d := h.startDuel(t, c, 10)
		for i := 0; i < 16 && d.State == "active" && missed == ""; i++ {
			if d.Question.Kind != "grammar" {
				_, d = h.answer(t, c, d, h.key(t, id))
				continue
			}
			var item, level string
			if err := h.pool.QueryRow(ctx, `
				select d.q_word, b.level from duels d join bank_items b on b.id = d.q_word where d.id = $1`, d.ID).Scan(&item, &level); err != nil {
				t.Fatal(err)
			}
			if (level != "A2" && level != "B1") || !strings.Contains(d.Question.Prompt, "___") || len(d.Question.Options) != 4 {
				t.Fatalf("floor 10 asked %s (%s): %+v", item, level, d.Question)
			}
			key := h.key(t, id)
			wrong := ""
			for _, o := range d.Question.Options {
				if o != key {
					wrong = o
				}
			}
			turn, _ := h.answer(t, c, d, wrong)
			if turn.Right || turn.Answer != key || turn.Explain == "" ||
				turn.Entry.Word != strings.Replace(d.Question.Prompt, "___", key, 1) {
				t.Fatalf("a wrong answer: %+v", turn)
			}
			missed = item
		}
	}
	if missed == "" {
		t.Fatal("no grammar question in five duels on floor 10")
	}
	var source, prompt string
	if err := h.pool.QueryRow(ctx, `select source, detail->>'prompt' from mistakes where kind = 'bank' and item = $1`, missed).
		Scan(&source, &prompt); err != nil || source != "duel" || !strings.Contains(prompt, "___") {
		t.Fatalf("the review: %q %q (%v)", source, prompt, err)
	}
}

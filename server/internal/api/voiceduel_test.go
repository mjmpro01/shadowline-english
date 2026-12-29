package api_test

import (
	"net/http"
	"testing"

	"github.com/shadowline/server/internal/store"
)

func TestAVoiceDuelIsFoughtByHowMuchWasHeard(t *testing.T) {
	h := newHarness(t)
	c, user := h.fighter(t, "learner@example.com")
	type reply struct {
		Turn store.DuelTurn `json:"turn"`
		Duel store.DuelView `json:"duel"`
	}
	d := expect[reply](t, c.json("POST", "/api/arena/duel/start", map[string]any{"floor": 1, "voice": true}), http.StatusOK).Duel
	if !d.Voice || d.Question.Kind != "say" || d.Question.Prompt == "" || d.Question.Hint == "" || d.Seconds < 15 {
		t.Fatalf("a voice duel: %+v, asked %+v", d, d.Question)
	}
	answer := func(d store.DuelView, said string) reply {
		t.Helper()
		return expect[reply](t, c.json("POST", "/api/arena/duel/answer", map[string]any{"id": d.ID, "turn": d.Turn, "answer": said}), http.StatusOK)
	}
	got := answer(d, d.Question.Prompt)
	if !got.Turn.Right || got.Turn.Speed != 100 || got.Turn.Dealt == 0 || got.Turn.Taken != 0 || len(got.Turn.Said) == 0 || !got.Turn.Said[0].Heard {
		t.Fatalf("said whole: %+v", got.Turn)
	}
	if n := h.count(t, `select coalesce(sum(fast), 0)::int from duels`); n != 0 {
		t.Fatal("saying it well is not answering fast")
	}
	d = got.Duel
	for d.Block {
		d = answer(d, h.key(t, user)).Duel
	}
	got = answer(d, "nothing like that at all xyzzy")
	if got.Turn.Right || got.Turn.Taken == 0 {
		t.Fatalf("something else said: %+v", got.Turn)
	}
	if n := h.count(t, `select count(*) from mistakes where source = 'duel' and kind = 'say'`); n != 1 {
		t.Fatalf("%d words to say again, want 1", n)
	}

	// No voice after all: the same turn, asked another way.
	quiet := expect[reply](t, c.json("POST", "/api/arena/duel/quiet", map[string]any{}), http.StatusOK).Duel
	if quiet.Voice || quiet.Turn != got.Duel.Turn || quiet.HP != got.Duel.HP || quiet.Question.Kind == "say" || len(quiet.Question.Options) == 0 {
		t.Fatalf("quiet: %+v, asked %+v", quiet, quiet.Question)
	}
	next := answer(quiet, h.key(t, user))
	if !next.Turn.Right || (next.Duel.Question != nil && next.Duel.Question.Kind == "say") {
		t.Fatalf("after it went quiet: %+v", next)
	}
	expectStatus(t, c.json("POST", "/api/arena/duel/flee", map[string]any{}), http.StatusNoContent)
	expectCode(t, c.json("POST", "/api/arena/duel/quiet", map[string]any{}), http.StatusConflict, "duel.over")
}

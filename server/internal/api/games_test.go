package api_test

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/shadowline/server/internal/store"
)

func TestAGameIsDrawnScoredAndPaidOnceADay(t *testing.T) {
	h := newHarness(t)
	learner := h.login("learner@example.com")
	round := func(game, level string) store.GameRound {
		t.Helper()
		return h.gameRound(t, learner, game, level)
	}
	state := func() store.GamesState {
		t.Helper()
		return expect[store.GamesState](t, learner.do("GET", "/api/games", "", nil), http.StatusOK)
	}
	if s := state(); s.Level != "A1" || len(s.Best) != 0 || len(s.Paid) != 0 || s.Coins != 5 {
		t.Fatalf("before a game: %+v", s)
	}
	for _, path := range []string{"chess/round?level=A1", "catch/round?level=C1", "catch/round"} {
		expectStatus(t, learner.do("GET", "/api/games/"+path, "", nil), http.StatusNotFound)
	}
	for _, e := range round("build", "B1").Words {
		if n := len(strings.Fields(e.Example)); n < 4 || n > 9 || e.Level != "B1" || e.ExampleVi == "" {
			t.Fatalf("a sentence to build: %+v", e)
		}
	}

	first := round("catch", "A2")
	words := first.Words
	if len(words) != 40 || words[0].Level != "A2" || words[0].MeaningVi == "" {
		t.Fatalf("%d words, first %+v", len(words), words[0])
	}
	// Five right, one wrong, one right: 10 × (1+1+1+2+2) + 10.
	answers := []store.GameAnswer{}
	for i, w := range words[:7] {
		answers = append(answers, store.GameAnswer{Word: w.Word, Right: i != 5})
	}
	play := store.GamePlay{Round: first.ID, Answers: answers}
	finish := func(game string, p store.GamePlay) *http.Response { return learner.json("POST", "/api/games/"+game, p) }
	if got := expect[store.GameResult](t, finish("catch", play), http.StatusOK); got != (store.GameResult{Score: 80, Best: 80, Coins: 5, Points: 96}) {
		t.Fatalf("the first play: %+v", got)
	}
	// Sent again, it is the same play.
	if got := expect[store.GameResult](t, finish("catch", play), http.StatusOK); got != (store.GameResult{Score: 80, Best: 80, Points: 96}) {
		t.Fatalf("sent again: %+v", got)
	}
	second := round("catch", "A2")
	better := store.GamePlay{Round: second.ID}
	for _, w := range second.Words[10:20] {
		better.Answers = append(better.Answers, store.GameAnswer{Word: w.Word, Right: true})
	}
	if got := expect[store.GameResult](t, finish("catch", better), http.StatusOK); got != (store.GameResult{Score: 220, Best: 220, Record: true, Points: 264}) {
		t.Fatalf("a record: %+v", got)
	}
	if s := state(); len(s.Best) != 1 || s.Best[0] != (store.GameBest{Game: "catch", Level: "A2", Score: 220, Plays: 2}) || len(s.Paid) != 1 {
		t.Fatalf("after two plays: %+v", s)
	}
	if n := h.count(t, `select count(*) from learning_events where kind = 'game'`); n != 1 {
		t.Fatalf("paid %d times", n)
	}

	// The word missed comes back: in the review, and in the next round.
	if n := h.count(t, `select count(*) from mistakes where source = 'game' and kind = 'meaning'`); n != 1 {
		t.Fatalf("%d words in the review, want 1", n)
	}
	found := false
	for _, w := range round("match", "B2").Words {
		found = found || w.Word == words[5].Word
	}
	if !found {
		t.Fatalf("%q was missed, and is not asked again", words[5].Word)
	}
	lines := round("build", "A1")
	expectStatus(t, finish("build", store.GamePlay{Round: lines.ID, Answers: []store.GameAnswer{{Word: lines.Words[0].Word}}}), http.StatusOK)
	if n := h.count(t, `select count(*) from mistakes where source = 'game' and kind = 'line'`); n != 1 {
		t.Fatalf("%d sentences in the review, want 1", n)
	}

	// Results no round could give: a word twice, one that was not drawn, a round
	// made up, another learner's, another game's, or answers quicker than a person.
	last := round("catch", "A1")
	good := []store.GameAnswer{{Word: last.Words[0].Word, Right: true}, {Word: last.Words[1].Word, Right: true}}
	for name, bad := range map[string]store.GamePlay{
		"twice":     {Round: last.ID, Answers: []store.GameAnswer{good[0], good[0]}},
		"not drawn": {Round: last.ID, Answers: []store.GameAnswer{{Word: "xyzzy", Right: true}}},
		"made up":   {Round: uuid.New(), Answers: good},
		"no round":  {Answers: good},
	} {
		if res := finish("catch", bad); res.StatusCode != http.StatusBadRequest {
			t.Errorf("%s: %d", name, res.StatusCode)
		}
	}
	expectStatus(t, h.login("other@example.com").json("POST", "/api/games/catch", store.GamePlay{Round: last.ID, Answers: good}), http.StatusBadRequest)
	expectStatus(t, finish("match", store.GamePlay{Round: last.ID, Answers: good}), http.StatusBadRequest)
	if _, err := h.pool.Exec(context.Background(), `update game_rounds set at = now() where id = $1`, last.ID); err != nil {
		t.Fatal(err)
	}
	expectStatus(t, finish("catch", store.GamePlay{Round: last.ID, Answers: good}), http.StatusBadRequest)
	expectStatus(t, finish("chess", play), http.StatusNotFound)
	expectStatus(t, h.anonymous().do("GET", "/api/games", "", nil), http.StatusUnauthorized)
}

// gameRound draws a round and has it begun two minutes ago.
func (h *harness) gameRound(t *testing.T, c *client, game, level string) store.GameRound {
	t.Helper()
	r := expect[store.GameRound](t, c.do("GET", "/api/games/"+game+"/round?level="+level, "", nil), http.StatusOK)
	if _, err := h.pool.Exec(context.Background(), `update game_rounds set at = at - interval '2 minutes' where id = $1`, r.ID); err != nil {
		t.Fatal(err)
	}
	return r
}

func TestTheGamesBoardAddsUpEachGamesBestOfTheWeek(t *testing.T) {
	h := newHarness(t)
	a, b := h.login("a@example.com"), h.login("b@example.com")
	play := func(c *client, game, level string, right int) {
		t.Helper()
		r := h.gameRound(t, c, game, level)
		p := store.GamePlay{Round: r.ID}
		for _, w := range r.Words[:right] {
			p.Answers = append(p.Answers, store.GameAnswer{Word: w.Word, Right: true})
		}
		expectStatus(t, c.json("POST", "/api/games/"+game, p), http.StatusOK)
	}
	board := func(c *client) store.GameBoard {
		t.Helper()
		return expect[store.GameBoard](t, c.do("GET", "/api/games/board", "", nil), http.StatusOK)
	}
	if got := board(a); len(got.Rows) != 0 || got.You != nil || got.DaysLeft < 1 {
		t.Fatalf("nobody has played: %+v", got)
	}
	play(a, "catch", "A1", 3) // 30
	play(a, "catch", "A1", 2) // 20: not her best
	play(a, "match", "A1", 1) // 10
	play(b, "catch", "B2", 3) // 60
	got := board(a)
	if len(got.Rows) != 2 || got.Rows[0].Points != 60 || got.Rows[0].Games != 1 || got.Rows[0].IsYou ||
		got.Rows[1].Points != 40 || got.Rows[1].Games != 2 || !got.Rows[1].IsYou || got.Rows[1].Rank != 2 {
		t.Fatalf("the week: %+v", got.Rows)
	}

	// A play from before rounds were checked is worth nothing; last week's are
	// last week's.
	if _, err := h.pool.Exec(context.Background(), `update game_plays set points = 0 where game = 'match'`); err != nil {
		t.Fatal(err)
	}
	if got := board(a); got.Rows[1].Points != 30 {
		t.Fatalf("an unchecked play counts: %+v", got.Rows)
	}
	if _, err := h.pool.Exec(context.Background(), `update game_plays set at = at - interval '7 days' where level = 'B2'`); err != nil {
		t.Fatal(err)
	}
	got = board(b)
	if len(got.Rows) != 1 || got.Rows[0].IsYou || got.You != nil || len(got.LastWeek) != 1 || !got.LastWeek[0].IsYou || got.LastWeek[0].Points != 60 {
		t.Fatalf("a new week: %+v", got)
	}
}

func TestAHuntIsForTheWrongWord(t *testing.T) {
	h := newHarness(t)
	c := h.login("learner@example.com")
	round := h.gameRound(t, c, "hunt", "B1")
	if len(round.Lines) != 20 || len(round.Words) != 0 {
		t.Fatalf("%d lines, %d words", len(round.Lines), len(round.Words))
	}
	answers := []store.GameAnswer{}
	for i, l := range round.Lines[:6] {
		if !strings.HasPrefix(l.ID, "b1-") || l.Why == "" || l.Right == "" || l.At >= len(l.Words) {
			t.Fatalf("a sentence to hunt in: %+v", l)
		}
		answers = append(answers, store.GameAnswer{Word: l.ID, Right: i != 2})
	}
	missed := answers[2].Word
	got := expect[store.GameResult](t, c.json("POST", "/api/games/hunt", store.GamePlay{Round: round.ID, Answers: answers}), http.StatusOK)
	// 10 + 10, a miss, 10 + 10 + 10; one and a half times over at B1.
	if got != (store.GameResult{Score: 50, Best: 50, Coins: 5, Points: 75}) {
		t.Fatalf("%+v", got)
	}
	if n := h.count(t, `select count(*) from mistakes where kind = 'bank' and source = 'game' and item = 'hunt:`+missed+`' and detail->>'answer' <> ''`); n != 1 {
		t.Fatalf("%d sentences to go over", n)
	}
	// It comes back in the next round, whatever its level.
	next := h.gameRound(t, c, "hunt", "A1")
	found, seen := false, map[string]bool{}
	for _, l := range next.Lines {
		found = found || l.ID == missed
		seen[l.ID] = true
	}
	if !found || len(seen) != 20 {
		t.Fatalf("the missed one there: %v, %d different", found, len(seen))
	}
}

func TestTheCafeGivesOutOrdersAndTheirTickets(t *testing.T) {
	h := newHarness(t)
	c := h.login("learner@example.com")
	round := h.gameRound(t, c, "cafe", "B2")
	if len(round.Orders) != 16 || len(round.Menu) != 5 || round.Orders[0].Say == "" || len(round.Orders[0].Ticket) != 5 {
		t.Fatalf("%+v", round)
	}
	answers := []store.GameAnswer{}
	for i, o := range round.Orders[:6] {
		answers = append(answers, store.GameAnswer{Word: o.ID, Right: i != 0})
	}
	got := expect[store.GameResult](t, c.json("POST", "/api/games/cafe", store.GamePlay{Round: round.ID, Answers: answers}), http.StatusOK)
	if got != (store.GameResult{Score: 70, Best: 70, Coins: 5, Points: 140}) {
		t.Fatalf("%+v", got)
	}
	if n := h.count(t, `select count(*) from mistakes`); n != 0 {
		t.Fatalf("%d mistakes kept", n)
	}
}

func TestTheEarTellsWordsApart(t *testing.T) {
	h := newHarness(t)
	c := h.login("learner@example.com")
	round := h.gameRound(t, c, "ear", "B1")
	if len(round.Sounds) != 40 || len(round.Words) != 0 || len(round.Sounds[0].Options) != 3 || round.Sounds[0].Why == "" {
		t.Fatalf("%+v", round)
	}
	answers := []store.GameAnswer{}
	for i, q := range round.Sounds[:6] {
		answers = append(answers, store.GameAnswer{Word: q.ID, Right: i != 2})
	}
	missed := round.Sounds[2]
	got := expect[store.GameResult](t, c.json("POST", "/api/games/ear", store.GamePlay{Round: round.ID, Answers: answers}), http.StatusOK)
	if got != (store.GameResult{Score: 50, Best: 50, Coins: 5, Points: 75}) {
		t.Fatalf("%+v", got)
	}
	if n := h.count(t, `select count(*) from mistakes where kind = 'bank' and source = 'game' and item = 'ear:`+strings.ReplaceAll(missed.ID, "'", "''")+`'
		and detail->>'prompt' like '/%/ = ___' and detail->>'explain' <> ''`); n != 1 {
		t.Fatalf("%d words to go over", n)
	}
	next := h.gameRound(t, c, "ear", "A1")
	if next.Sounds[0].ID != missed.ID {
		t.Fatalf("the missed one first: %+v", next.Sounds[0])
	}
}

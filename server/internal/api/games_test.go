package api_test

import (
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/shadowline/server/internal/store"
)

func TestAGameIsDrawnScoredAndPaidOnceADay(t *testing.T) {
	h := newHarness(t)
	learner := h.login("learner@example.com")
	round := func(game, level string) []store.WordbankEntry {
		t.Helper()
		return expect[struct {
			Words []store.WordbankEntry `json:"words"`
		}](t, learner.do("GET", "/api/games/"+game+"/round?level="+level, "", nil), http.StatusOK).Words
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
	for _, e := range round("build", "B1") {
		if n := len(strings.Fields(e.Example)); n < 4 || n > 9 || e.Level != "B1" || e.ExampleVi == "" {
			t.Fatalf("a sentence to build: %+v", e)
		}
	}

	words := round("catch", "A2")
	if len(words) != 40 || words[0].Level != "A2" || words[0].MeaningVi == "" {
		t.Fatalf("%d words, first %+v", len(words), words[0])
	}
	// Five right, one wrong, one right: 10 × (1+1+1+2+2) + 10.
	answers := []store.GameAnswer{}
	for i, w := range words[:7] {
		answers = append(answers, store.GameAnswer{Word: w.Word, Right: i != 5})
	}
	play := store.GamePlay{Key: uuid.New(), Level: "A2", Answers: answers}
	finish := func(game string, p store.GamePlay) *http.Response { return learner.json("POST", "/api/games/"+game, p) }
	if got := expect[store.GameResult](t, finish("catch", play), http.StatusOK); got != (store.GameResult{Score: 80, Best: 80, Coins: 5}) {
		t.Fatalf("the first play: %+v", got)
	}
	// Sent again, it is the same play.
	if got := expect[store.GameResult](t, finish("catch", play), http.StatusOK); got != (store.GameResult{Score: 80, Best: 80}) {
		t.Fatalf("sent again: %+v", got)
	}
	better := store.GamePlay{Key: uuid.New(), Level: "A2"}
	for _, w := range words[10:20] {
		better.Answers = append(better.Answers, store.GameAnswer{Word: w.Word, Right: true})
	}
	if got := expect[store.GameResult](t, finish("catch", better), http.StatusOK); got != (store.GameResult{Score: 220, Best: 220, Record: true}) {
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
	for _, w := range round("match", "B2") {
		found = found || w.Word == words[5].Word
	}
	if !found {
		t.Fatalf("%q was missed, and is not asked again", words[5].Word)
	}
	line := round("build", "A1")[0]
	expectStatus(t, finish("build", store.GamePlay{Key: uuid.New(), Level: "A1", Answers: []store.GameAnswer{{Word: line.Word}}}), http.StatusOK)
	if n := h.count(t, `select count(*) from mistakes where source = 'game' and kind = 'line'`); n != 1 {
		t.Fatalf("%d sentences in the review, want 1", n)
	}

	// Results no round could give.
	twice := []store.GameAnswer{{Word: words[0].Word, Right: true}, {Word: words[0].Word, Right: true}}
	for _, bad := range []store.GamePlay{
		{Key: uuid.New(), Level: "A1", Answers: twice},
		{Key: uuid.New(), Level: "A1", Answers: []store.GameAnswer{{Word: "xyzzy", Right: true}}},
		{Level: "A1"},
	} {
		expectStatus(t, finish("catch", bad), http.StatusBadRequest)
	}
	expectStatus(t, finish("chess", play), http.StatusNotFound)
	expectStatus(t, h.anonymous().do("GET", "/api/games", "", nil), http.StatusUnauthorized)
}

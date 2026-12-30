package api_test

import (
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/shadowline/server/internal/cases"
	"github.com/shadowline/server/internal/store"
)

func TestACaseIsSolvedByTheLieAndTheClue(t *testing.T) {
	h := newHarness(t)
	c := h.login("learner@example.com")
	list := func() store.CaseList {
		t.Helper()
		return expect[store.CaseList](t, c.do("GET", "/api/cases", "", nil), http.StatusOK)
	}
	accuse := func(id string, a cases.Accusation, misses int) *http.Response {
		return c.json("POST", "/api/cases/"+id+"/accuse", map[string]int{"suspect": a.Suspect, "line": a.Line, "clue": a.Clue, "misses": misses})
	}
	if l := list(); len(l.Cases) != len(cases.All) || l.Paid || l.Coins != 5 || l.Cases[0].Stars != nil {
		t.Fatalf("%+v", l)
	}

	// Open: neither the answer nor the Vietnamese is sent.
	first, second := cases.All[0], cases.All[1]
	res := c.do("GET", "/api/cases/"+first.ID, "", nil)
	body, _ := io.ReadAll(res.Body)
	res.Body.Close()
	if s := string(body); res.StatusCode != 200 || strings.Contains(s, first.Why.En) || strings.Contains(s, first.Clues[0].Vi) || strings.Contains(s, first.Suspects[0].Lines[0].Vi) || !strings.Contains(s, `"answer":null`) {
		t.Fatalf("%d: %s", res.StatusCode, s)
	}

	// The right line against the wrong clue is a miss; so is sending it twice, once.
	wrong := first.Answer
	wrong.Clue = (wrong.Clue + 1) % len(first.Clues)
	got := expect[store.CaseVerdict](t, accuse(first.ID, wrong, 0), http.StatusOK)
	if got.Right || !got.Liar || got.Case.Misses != 1 || got.Case.Liar != nil || got.Case.Answer != nil {
		t.Fatalf("a miss: %+v", got)
	}
	expectStatus(t, accuse(first.ID, wrong, 0), http.StatusConflict)
	got = expect[store.CaseVerdict](t, accuse(first.ID, first.Answer, 1), http.StatusOK)
	if !got.Right || got.Coins != 5 || *got.Case.Stars != 2 || got.Case.Why.Vi == "" || *got.Case.Answer != first.Answer || got.Case.Clues[0].Vi == "" || got.Case.Next != second.ID {
		t.Fatalf("solved: %+v", got)
	}
	expectStatus(t, accuse(first.ID, first.Answer, 1), http.StatusConflict)
	if n := h.count(t, `select count(*) from learning_events where kind = 'game'`); n != 1 {
		t.Fatalf("%d games logged", n)
	}

	// Three misses close it, the liar told before the last.
	wrong = second.Answer
	wrong.Suspect = (wrong.Suspect + 1) % len(second.Suspects)
	expectStatus(t, accuse(second.ID, wrong, 0), http.StatusOK)
	got = expect[store.CaseVerdict](t, accuse(second.ID, wrong, 1), http.StatusOK)
	if got.Liar || got.Case.Liar == nil || *got.Case.Liar != second.Answer.Suspect {
		t.Fatalf("before the last try: %+v", got.Case)
	}
	got = expect[store.CaseVerdict](t, accuse(second.ID, wrong, 2), http.StatusOK)
	if got.Coins != 0 || *got.Case.Stars != 0 || got.Case.Answer == nil {
		t.Fatalf("unsolved: %+v", got)
	}

	// Another solved the same day pays nothing more.
	third := cases.All[2]
	got = expect[store.CaseVerdict](t, accuse(third.ID, third.Answer, 0), http.StatusOK)
	if got.Coins != 0 || *got.Case.Stars != 3 {
		t.Fatalf("the day's second: %+v", got)
	}
	if l := list(); !l.Paid || *l.Cases[0].Stars != 2 || *l.Cases[1].Stars != 0 || l.Cases[3].Stars != nil {
		t.Fatalf("%+v", l)
	}
	expectStatus(t, accuse(cases.All[3].ID, cases.Accusation{Suspect: 9}, 0), http.StatusBadRequest)
	expectStatus(t, c.do("GET", "/api/cases/nothing", "", nil), http.StatusNotFound)
}

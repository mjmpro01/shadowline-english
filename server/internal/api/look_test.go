package api_test

import (
	"net/http"
	"testing"

	"github.com/shadowline/server/internal/look"
	"github.com/shadowline/server/internal/store"
)

func TestALessonInPicturesIsFinished(t *testing.T) {
	h := newHarness(t)
	c := h.login("learner@example.com")
	list := func() store.LookList {
		t.Helper()
		return expect[store.LookList](t, c.do("GET", "/api/look", "", nil), http.StatusOK)
	}
	finish := func(unit string, slips int, missed ...string) *http.Response {
		return c.json("POST", "/api/look/"+unit+"/finish", map[string]any{"slips": slips, "missed": missed})
	}
	if l := list(); len(l.Units) != len(look.All) || l.Paid || l.Coins != 5 || l.Units[0].Stars != nil || len(l.Units[0].Words) != 5 {
		t.Fatalf("%+v", l)
	}
	unit := func(id string) store.LookUnit {
		t.Helper()
		return expect[store.LookUnit](t, c.do("GET", "/api/look/"+id, "", nil), http.StatusOK)
	}
	if u := unit("food"); len(u.Verbs) != 5 || len(u.Known) != 0 || len(u.Story) != 6 {
		t.Fatalf("%+v", u)
	}
	expectStatus(t, c.do("GET", "/api/look/nothing", "", nil), http.StatusNotFound)
	expectStatus(t, finish("nothing", 0), http.StatusNotFound)
	expectStatus(t, finish("moving", -1), http.StatusBadRequest)
	expectStatus(t, finish("moving", 1, "eat"), http.StatusBadRequest)

	expectStatus(t, c.do("GET", "/api/look/practice", "", nil), http.StatusNotFound)
	expectStatus(t, finish("practice", 0), http.StatusNotFound)

	got := expect[store.LookDone](t, finish("moving", 3, "run", "sit"), http.StatusOK)
	if got.Stars != 2 || got.Coins != 5 || got.Next != "food" {
		t.Fatalf("%+v", got)
	}
	// What was learnt comes back in the next, and what was missed in the review.
	if u := unit("food"); len(u.Known) != 5 || u.Known[0].ID != "walk" {
		t.Fatalf("known: %+v", u.Known)
	}
	if n := h.count(t, `select count(*) from mistakes where source = 'game' and kind = 'meaning' and item in ('run', 'sit')
		and detail->>'meaningVi' <> '' and detail->>'example' <> ''`); n != 2 {
		t.Fatalf("%d mistakes", n)
	}
	// The best stays, and a day pays once.
	if got = expect[store.LookDone](t, finish("moving", 0), http.StatusOK); got.Stars != 3 || got.Coins != 0 {
		t.Fatalf("%+v", got)
	}
	expectStatus(t, finish("moving", 9), http.StatusOK)
	if l := list(); !l.Paid || *l.Units[0].Stars != 3 {
		t.Fatalf("%+v", l)
	}
	// Practice is of what is done, and is no lesson of the list.
	if u := unit("practice"); len(u.Verbs) != 5 || u.Story == nil || len(u.Story) != 0 {
		t.Fatalf("practice: %+v", u)
	}
	expectStatus(t, finish("practice", 1, "eat"), http.StatusBadRequest)
	if got = expect[store.LookDone](t, finish("practice", 1, "walk"), http.StatusOK); got.Next != "" || got.Coins != 0 {
		t.Fatalf("practice: %+v", got)
	}
	if l := list(); len(l.Units) != len(look.All) {
		t.Fatalf("%d lessons", len(l.Units))
	}
	last := look.All[len(look.All)-1].ID
	if got = expect[store.LookDone](t, finish(last, 0), http.StatusOK); got.Next != "" {
		t.Fatalf("after the last: %+v", got)
	}
	if n := h.count(t, `select count(*) from learning_events where kind = 'game'`); n != 1 {
		t.Fatalf("%d games logged", n)
	}
	expectStatus(t, h.anonymous().do("GET", "/api/look", "", nil), http.StatusUnauthorized)
}

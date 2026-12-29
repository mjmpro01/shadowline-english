package api_test

import (
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/shadowline/server/internal/store"
)

func TestATOEICPartIsPractisedItemByItem(t *testing.T) {
	h := newHarness(t)
	learner := h.login("learner@example.com")
	cards := func(c *client) []store.ToeicPartCard {
		t.Helper()
		return expect[struct {
			Parts []store.ToeicPartCard `json:"parts"`
		}](t, c.do("GET", "/api/toeic/practice", "", nil), http.StatusOK).Parts
	}
	if got := cards(learner); len(got) != 7 || got[4].Part != 5 || got[4].Items != 144 || got[4].Seen != 0 || got[4].Listening || !got[3].Listening {
		t.Fatalf("the parts: %+v", got)
	}

	resp := learner.do("GET", "/api/toeic/practice/2", "", nil)
	raw, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK || strings.Contains(string(raw), `"answer":`) || strings.Contains(string(raw), `"explain":`) {
		t.Fatalf("the set gives its answers away (%d): %.300s", resp.StatusCode, raw)
	}
	for _, bad := range []string{"0", "8", "x"} {
		expectStatus(t, learner.do("GET", "/api/toeic/practice/"+bad, "", nil), http.StatusNotFound)
	}

	set := func() []store.BankToeicItem {
		t.Helper()
		return expect[store.BankPart](t, learner.do("GET", "/api/toeic/practice/5", "", nil), http.StatusOK).Items
	}
	answer := func(item string, answers map[string]int) *http.Response {
		return learner.json("POST", "/api/toeic/practice", map[string]any{"item": item, "answers": answers})
	}
	first := set()
	if len(first) != 10 {
		t.Fatalf("a set of %d", len(first))
	}
	// Nine right, one wrong: the sentence comes back in the review.
	seen := map[string]bool{}
	for i, it := range first {
		seen[it.ID] = true
		key := expect[map[string]int](t, learner.do("GET", "/api/test/bank/"+testOf(t, h, it.ID)+"/key", "", nil), http.StatusOK)[it.ID]
		choice := key
		if i == 0 {
			choice = (key + 1) % 4
		}
		done := expect[store.ToeicPracticed](t, answer(it.ID, map[string]int{it.ID: choice}), http.StatusOK)
		if done.Asked != 1 || (done.Got == 1) != (i > 0) || done.Item.Explain == "" || done.Item.Answer != key {
			t.Fatalf("marked: %+v", done)
		}
	}
	if n := h.count(t, `select count(*) from mistakes where kind = 'bank'`); n != 1 {
		t.Fatalf("%d mistakes in the review, want 1", n)
	}
	if n := h.count(t, `select count(*) from learning_events where kind = 'toeic_part'`); n != 1 {
		t.Fatalf("practice counted %d times toward the goal", n)
	}
	if got := cards(learner)[4]; got.Seen != 10 || got.Got != 9 || got.Asked != 10 {
		t.Fatalf("part 5 after a set: %+v", got)
	}
	for _, it := range set() {
		if seen[it.ID] {
			t.Fatalf("%s is asked again before the rest", it.ID)
		}
	}

	// Once all have been practised, the one got wrong comes first.
	if _, err := h.pool.Exec(t.Context(), `insert into toeic_practice (user_id, item_id, got, asked, last_at)
		select u.id, i.id, 1, 1, now() - interval '9 days' from users u, bank_items i
		where u.email = 'learner@example.com' and i.id like 'toeic-p5-%' on conflict do nothing`); err != nil {
		t.Fatal(err)
	}
	if got := set()[0].ID; got != first[0].ID {
		t.Fatalf("%s comes first, want the one got wrong, %s", got, first[0].ID)
	}

	// A set of questions is marked together, what is left counting as wrong.
	talk := expect[store.BankPart](t, learner.do("GET", "/api/toeic/practice/4", "", nil), http.StatusOK).Items[0]
	done := expect[store.ToeicPracticed](t, answer(talk.ID, nil), http.StatusOK)
	if done.Got != 0 || done.Asked != 3 || len(done.Item.Lines) == 0 {
		t.Fatalf("a talk left blank: %+v", done)
	}
	expectCode(t, answer(talk.ID, map[string]int{"toeic-p5-01": 0}), http.StatusBadRequest, "test.badSheet")

	// A full test's questions are not for practice.
	var full string
	if err := h.pool.QueryRow(t.Context(), `select sections->'parts'->'5'->>0 from bank_tests where id = 'toeic-full-1'`).Scan(&full); err != nil {
		t.Fatal(err)
	}
	expectStatus(t, answer(full, map[string]int{full: 0}), http.StatusNotFound)
	if got := cards(h.login("other@example.com"))[4]; got.Seen != 0 {
		t.Fatalf("another learner has %+v", got)
	}
}

// testOf is the test an item belongs to.
func testOf(t *testing.T, h *harness, item string) string {
	t.Helper()
	var id string
	if err := h.pool.QueryRow(t.Context(), `select id from bank_tests where sections->'parts'->'5' ? $1`, item).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

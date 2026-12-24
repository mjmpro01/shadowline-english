package api_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
)

// Câu hỏi hôm nay: one bank question a day at the learner's path level, the
// same all day, answered once; right is a point, wrong goes to the review.

type todaysQuestionJSON struct {
	Day     string   `json:"day"`
	ID      string   `json:"id"`
	Level   string   `json:"level"`
	Stem    string   `json:"stem"`
	Options []string `json:"options"`
	Chosen  *int     `json:"chosen"`
	Answer  *int     `json:"answer"`
	Explain string   `json:"explain"`
	First   bool     `json:"first"`
}

func TestTodaysQuestionIsAskedOnceADay(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()

	// Before a path is chosen: A1. The answer stays hidden until answered.
	c := h.login("question@example.com")
	q := expect[todaysQuestionJSON](t, c.do("GET", "/api/today/question", "", nil), http.StatusOK)
	if q.Level != "A1" || !strings.HasPrefix(q.ID, "a1-gv-") || !strings.Contains(q.Stem, "___") || len(q.Options) != 4 ||
		q.Chosen != nil || q.Answer != nil || q.Explain != "" {
		t.Fatalf("before answering: %+v", q)
	}
	if again := expect[todaysQuestionJSON](t, c.do("GET", "/api/today/question", "", nil), http.StatusOK); again.ID != q.ID {
		t.Fatalf("a second question today: %s, then %s", q.ID, again.ID)
	}
	expectCode(t, c.json("POST", "/api/today/question", map[string]any{"choice": 4}), http.StatusBadRequest, "question.badChoice")
	expectCode(t, c.json("POST", "/api/today/question", map[string]any{}), http.StatusBadRequest, "question.badChoice")

	var right int
	if err := h.pool.QueryRow(ctx, `select (content->>'answer')::int from bank_items where id = $1`, q.ID).Scan(&right); err != nil {
		t.Fatal(err)
	}
	got := expect[todaysQuestionJSON](t, c.json("POST", "/api/today/question", map[string]any{"choice": right}), http.StatusOK)
	if !got.First || got.Chosen == nil || *got.Chosen != right || got.Answer == nil || *got.Answer != right || got.Explain == "" {
		t.Fatalf("answered right: %+v", got)
	}
	// Once only: a second answer gets the first back, and no second point.
	again := expect[todaysQuestionJSON](t, c.json("POST", "/api/today/question", map[string]any{"choice": (right + 1) % 4}), http.StatusOK)
	if again.First || *again.Chosen != right {
		t.Fatalf("answered again: %+v", again)
	}
	var points int
	if err := h.pool.QueryRow(ctx, `select coalesce(sum(points), 0)::int from learning_events where kind = 'daily_question'`).Scan(&points); err != nil || points != 1 {
		t.Fatalf("%d points (%v)", points, err)
	}

	// On the path at B1: a B1 question; a wrong answer goes to the review.
	d := h.login("question-b1@example.com")
	expect[pathJSON](t, d.json("PUT", "/api/path/start", map[string]any{"stage": "b1"}), http.StatusOK)
	b := expect[todaysQuestionJSON](t, d.do("GET", "/api/today/question", "", nil), http.StatusOK)
	if b.Level != "B1" || !strings.HasPrefix(b.ID, "b1-gv-") {
		t.Fatalf("at B1: %+v", b)
	}
	if err := h.pool.QueryRow(ctx, `select (content->>'answer')::int from bank_items where id = $1`, b.ID).Scan(&right); err != nil {
		t.Fatal(err)
	}
	wrong := expect[todaysQuestionJSON](t, d.json("POST", "/api/today/question", map[string]any{"choice": (right + 1) % 4}), http.StatusOK)
	if wrong.First || *wrong.Answer != right {
		t.Fatalf("answered wrong: %+v", wrong)
	}
	var source string
	if err := h.pool.QueryRow(ctx, `select source from mistakes where kind = 'bank' and item = $1`, b.ID).Scan(&source); err != nil || source != "daily" {
		t.Fatalf("the review: %q (%v)", source, err)
	}
}

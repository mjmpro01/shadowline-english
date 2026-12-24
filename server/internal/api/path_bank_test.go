package api_test

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/shadowline/server/internal/store"
)

// The bank's grammar questions in the path: a lesson asks two on what it
// teaches, a stage exam eight, a placement block two of its level; a wrong
// one goes to the review, if it is a question the quiz could have asked.

type pathBankJSON struct {
	ID      string   `json:"id"`
	Tag     string   `json:"tag"`
	Stem    string   `json:"stem"`
	Options []string `json:"options"`
	Answer  string   `json:"answer"`
	Explain string   `json:"explain"`
}

func checkBank(t *testing.T, where string, got []pathBankJSON, n int, level string) {
	t.Helper()
	if len(got) != n {
		t.Fatalf("%s: %d bank questions, want %d", where, len(got), n)
	}
	seen := map[string]bool{}
	for _, b := range got {
		if seen[b.ID] || !strings.HasPrefix(b.ID, strings.ToLower(level)+"-gv-") || !strings.Contains(b.Stem, "___") ||
			len(b.Options) != 4 || b.Explain == "" {
			t.Fatalf("%s: %+v", where, b)
		}
		seen[b.ID] = true
		right := 0
		for _, o := range b.Options {
			if o == b.Answer {
				right++
			}
		}
		if right != 1 {
			t.Fatalf("%s: %s has its answer %d times among its options", where, b.ID, right)
		}
	}
}

func TestPathQuizzesAskTheBanksGrammar(t *testing.T) {
	h := newHarness(t)
	c := h.login("grammar@example.com")
	expect[pathJSON](t, c.json("PUT", "/api/path/start", map[string]any{"stage": "a1"}), http.StatusOK)

	// a1-01 teaches to be: both its questions are on it.
	lesson := expect[struct {
		Tags []string       `json:"tags"`
		Bank []pathBankJSON `json:"bank"`
	}](t, c.do("GET", "/api/path/lessons/a1-01", "", nil), http.StatusOK)
	checkBank(t, "a1-01", lesson.Bank, 2, "A1")
	if len(lesson.Tags) != 1 || lesson.Tags[0] != "to-be" || lesson.Bank[0].Tag != "to-be" || lesson.Bank[1].Tag != "to-be" {
		t.Fatalf("a1-01: tags %v, bank %+v", lesson.Tags, lesson.Bank)
	}
	// Zero has no grammar to ask.
	zero := expect[struct {
		Bank []pathBankJSON `json:"bank"`
	}](t, c.do("GET", "/api/path/lessons/zero-01", "", nil), http.StatusOK)
	if zero.Bank == nil || len(zero.Bank) != 0 {
		t.Fatalf("zero-01 asks %+v", zero.Bank)
	}

	exam := expect[struct {
		Bank []pathBankJSON `json:"bank"`
	}](t, c.do("GET", "/api/path/exams/a1", "", nil), http.StatusOK)
	checkBank(t, "the A1 exam", exam.Bank, 8, "A1")

	placement := expect[struct {
		Stages []struct {
			ID   string         `json:"id"`
			Bank []pathBankJSON `json:"bank"`
		} `json:"stages"`
	}](t, c.do("GET", "/api/path/placement", "", nil), http.StatusOK)
	levels := []string{"", "A1", "A2", "B1", "B2", "B2"}
	for i, st := range placement.Stages {
		if levels[i] == "" {
			if len(st.Bank) != 0 {
				t.Fatalf("%s asks %+v", st.ID, st.Bank)
			}
			continue
		}
		checkBank(t, "placement "+st.ID, st.Bank, 2, levels[i])
	}

	// Wrong answers: the lesson's own, one of another level, and one that is
	// not in the bank. Only the first is kept.
	other := expect[struct {
		Bank []pathBankJSON `json:"bank"`
	}](t, c.do("GET", "/api/path/exams/a2", "", nil), http.StatusOK)
	wrong := []map[string]string{
		{"kind": "bank", "item": lesson.Bank[0].ID},
		{"kind": "bank", "item": other.Bank[0].ID},
		{"kind": "bank", "item": "a1-gv-999"},
	}
	expect[lessonFinishJSON](t, c.json("POST", "/api/path/lessons/a1-01/finish", map[string]any{"score": 50, "wrong": wrong}), http.StatusOK)
	var item, source, prompt, answer string
	var n int
	if err := h.pool.QueryRow(context.Background(), `
		select count(*) over (), item, source, detail->>'prompt', detail->>'answer' from mistakes where kind = 'bank'`).
		Scan(&n, &item, &source, &prompt, &answer); err != nil {
		t.Fatal(err)
	}
	if n != 1 || item != lesson.Bank[0].ID || source != store.FromPath || prompt != lesson.Bank[0].Stem || answer != lesson.Bank[0].Answer {
		t.Fatalf("kept %d: %s from %s, %q → %q", n, item, source, prompt, answer)
	}

	// An exam's is kept as the exam's.
	missed := exam.Bank[0].ID
	if missed == lesson.Bank[0].ID {
		missed = exam.Bank[1].ID
	}
	expectStatus(t, c.json("POST", "/api/path/exams/a1/finish", map[string]any{
		"score": 60, "wrong": []map[string]string{{"kind": "bank", "item": missed}},
	}), http.StatusOK)
	if err := h.pool.QueryRow(context.Background(), `select source from mistakes where kind = 'bank' and item = $1`, missed).
		Scan(&source); err != nil || source != store.FromExam {
		t.Fatalf("the exam's: %q (%v)", source, err)
	}
}

// BankPick: the level's questions on the tags first, the ones no test uses
// before those a test does, the level's others when the tags run short, and
// never an excluded one.
func TestBankPickDrawsFromTheTagsAndSparesTheTests(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	inTest := map[string]bool{}
	rows, err := h.pool.Query(ctx, `select jsonb_path_query(sections, '$.**')#>>'{}' from bank_tests where level = 'A1'`)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var id *string
		if err := rows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		if id != nil && strings.HasPrefix(*id, "a1-") {
			inTest[*id] = true
		}
	}
	rows.Close()
	var free, all int
	if err := h.pool.QueryRow(ctx, `select count(*) filter (where not (id = any($1))), count(*) from bank_items
		where level = 'A1' and type = 'gv' and tag = 'present-continuous'`, keys(inTest)).Scan(&free, &all); err != nil {
		t.Fatal(err)
	}
	if free == 0 || free == all {
		t.Fatalf("present-continuous: %d free of %d; the test needs both kinds", free, all)
	}

	for range 5 {
		got, err := h.store.BankPick(ctx, store.BankPickQuery{Level: "A1", Tags: []string{"present-continuous"}, N: all + 3})
		if err != nil {
			t.Fatal(err)
		}
		if len(got) != all+3 {
			t.Fatalf("drew %d", len(got))
		}
		for i, b := range got {
			switch {
			case i < free && (b.Tag != "present-continuous" || inTest[b.ID]):
				t.Fatalf("%d: %s (%s), want a free one on the tag first", i, b.ID, b.Tag)
			case i >= free && i < all && (b.Tag != "present-continuous" || !inTest[b.ID]):
				t.Fatalf("%d: %s (%s), want the tag's tested ones next", i, b.ID, b.Tag)
			case i >= all && (b.Tag == "present-continuous" || !strings.HasPrefix(b.ID, "a1-gv-")):
				t.Fatalf("%d: %s (%s), want the level's others last", i, b.ID, b.Tag)
			}
		}
		again, err := h.store.BankPick(ctx, store.BankPickQuery{Level: "A1", Tags: []string{"present-continuous"}, N: 2, Exclude: []string{got[0].ID}})
		if err != nil || len(again) != 2 || again[0].ID == got[0].ID || again[1].ID == got[0].ID {
			t.Fatalf("excluding %s: %+v (%v)", got[0].ID, again, err)
		}
	}
	if none, err := h.store.BankPick(ctx, store.BankPickQuery{Level: "", N: 3}); err != nil || len(none) != 0 {
		t.Fatalf("no level: %+v (%v)", none, err)
	}
}

func keys(m map[string]bool) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	return out
}

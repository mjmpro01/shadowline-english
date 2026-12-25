package api_test

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/shadowline/server/internal/store"
)

// A TOEIC mini test: asked by part with what is heard kept out of sight,
// marked as an estimated score, and its part 5 mistakes kept for Ôn lỗi sai.
func TestATOEICMiniTestIsHeardMarkedAndScored(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	learner := h.login("learner@example.com")

	// Part 1's first photo has its audio; the rest are read by the browser.
	clip, err := h.store.CreateClip(ctx, store.NewClip{Title: "toeic-p1-01", Kind: "bank"}, uuid.Nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := h.pool.Exec(ctx, `insert into bank_audio (item_id, clip_id, script_hash, voice)
		values ('toeic-p1-01', $1, 'x', 'tone')`, clip.ID); err != nil {
		t.Fatal(err)
	}

	resp := learner.do("GET", "/api/bank/tests/toeic-t1", "", nil)
	raw, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK || strings.Contains(string(raw), `"answer":`) || strings.Contains(string(raw), `"explain":`) ||
		strings.Contains(string(raw), `"photo":`) {
		t.Fatalf("the test gives its answers away (%d): %.300s", resp.StatusCode, raw)
	}
	var test store.BankTest
	if err := json.Unmarshal(raw, &test); err != nil {
		t.Fatal(err)
	}
	if test.Level != "TOEIC" || test.Minutes != 30 || len(test.Parts) != 7 {
		t.Fatalf("the test: %+v", test)
	}
	p1 := test.Parts[0].Items
	if len(p1) != 3 || p1[0].ClipID == nil || len(p1[0].Lines) != 0 || strings.Join(p1[0].Options, "") != "ABCD" ||
		p1[0].Scene == "" || p1[1].ClipID != nil || len(p1[1].Lines) != 4 {
		t.Fatalf("part 1: %+v", p1)
	}
	p2 := test.Parts[1].Items
	if len(p2) != 7 || p2[0].Text != "" || strings.Join(p2[0].Options, "") != "ABC" || !test.Parts[1].Listening {
		t.Fatalf("part 2: %+v", p2[0])
	}
	p5 := test.Parts[4].Items
	if len(p5) != 12 || p5[0].Stem == "" || len(p5[0].Options) != 4 || test.Parts[4].Listening {
		t.Fatalf("part 5: %+v", p5[0])
	}
	if p6 := test.Parts[5].Items[0]; !strings.Contains(p6.Text, "[4]") || len(p6.Questions) != 4 {
		t.Fatalf("part 6: %+v", p6)
	}

	// Every answer right but two part 5 sentences.
	key, err := h.store.BankAnswerKey(ctx, "toeic-t1")
	if err != nil {
		t.Fatal(err)
	}
	if len(key) != 50 {
		t.Fatalf("%d questions", len(key))
	}
	answers := map[string]int{}
	for id, a := range key {
		answers[id] = a
	}
	answers[p5[0].ID] = (key[p5[0].ID] + 1) % 4
	delete(answers, p5[1].ID)
	done := expect[bankResultJSON](t, learner.json("POST", "/api/bank/tests/toeic-t1/finish",
		map[string]any{"attemptKey": uuid.NewString(), "answers": answers}), http.StatusOK)
	s := done.Marked.Score
	if s == nil || s.ListeningRight != 25 || s.ReadingRight != 23 || s.Listening != 495 || done.Marked.Total != 495+s.Reading ||
		len(done.Marked.Wrong) != 2 || len(done.Marked.Sections) != 7 || !done.First {
		t.Fatalf("marked: %+v %+v", done.Marked, s)
	}
	// The result shows what was heard: the statements and the script.
	if done.Items[0].Options[0] == "A" || len(done.Items[0].Lines) != 4 || done.Items[0].Explain == "" {
		t.Fatalf("the result's part 1: %+v", done.Items[0])
	}
	var mistakes int
	if err := h.pool.QueryRow(ctx, `select count(*) from mistakes where kind = 'bank' and item like 'toeic-p5-%'`).Scan(&mistakes); err != nil {
		t.Fatal(err)
	}
	if mistakes != 2 {
		t.Fatalf("%d mistakes", mistakes)
	}
}

// A full TOEIC test: 200 questions in two hours, its multiple-passage sets
// sent with their texts, and each half takeable alone with its own estimate.
// The list shows the best whole test apart from the best of each half.
func TestAFullTOEICTestCanBeTakenWholeOrByHalf(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	learner := h.login("learner@example.com")

	test := expect[store.BankTest](t, learner.do("GET", "/api/bank/tests/toeic-full-1", "", nil), http.StatusOK)
	if test.Form != "full" || test.Minutes != 120 || len(test.Parts) != 7 || len(test.Parts[1].Items) != 25 {
		t.Fatalf("the test: %s %d minutes, %d parts", test.Form, test.Minutes, len(test.Parts))
	}
	sets := 0
	for _, it := range test.Parts[6].Items {
		if len(it.Texts) > 0 {
			sets++
			if it.Text != "" || len(it.Questions) != 5 || it.Texts[0].Text == "" {
				t.Fatalf("a set of texts: %+v", it)
			}
		}
	}
	if sets != 5 {
		t.Fatalf("%d sets of several texts", sets)
	}

	key, err := h.store.BankAnswerKey(ctx, "toeic-full-1")
	if err != nil {
		t.Fatal(err)
	}
	if len(key) != 200 {
		t.Fatalf("%d questions", len(key))
	}
	reading := map[string]int{}
	listening := map[string]int{}
	for _, part := range test.Parts {
		for _, it := range part.Items {
			ids := []string{it.ID}
			if len(it.Questions) > 0 {
				ids = ids[:0]
				for _, q := range it.Questions {
					ids = append(ids, q.ID)
				}
			}
			for _, id := range ids {
				if part.Listening {
					listening[id] = key[id]
				} else {
					reading[id] = key[id]
				}
			}
		}
	}

	finish := func(half string, answers map[string]int) *http.Response {
		return learner.json("POST", "/api/bank/tests/toeic-full-1/finish",
			map[string]any{"attemptKey": uuid.NewString(), "answers": answers, "half": half})
	}
	// The reading half alone, all right: its own estimate, and only its parts.
	done := expect[bankResultJSON](t, finish("reading", reading), http.StatusOK)
	s := done.Marked.Score
	if s.Reading != 495 || s.Listening != 0 || s.Half != "reading" || done.Marked.Total != 495 ||
		len(done.Marked.Sections) != 3 || len(done.Items) != 30+4+15 {
		t.Fatalf("reading alone: %+v, %d parts, %d items", s, len(done.Marked.Sections), len(done.Items))
	}
	// A half answers its own parts only, and a half is for a full test only.
	expectCode(t, finish("reading", listening), http.StatusBadRequest, "test.badSheet")
	expectCode(t, finish("both", reading), http.StatusBadRequest, "test.badHalf")
	expectCode(t, learner.json("POST", "/api/bank/tests/toeic-t1/finish",
		map[string]any{"attemptKey": uuid.NewString(), "answers": map[string]int{}, "half": "reading"}),
		http.StatusBadRequest, "test.badHalf")

	card := func() store.BankTestCard {
		list := expect[struct {
			Tests []store.BankTestCard `json:"tests"`
		}](t, learner.do("GET", "/api/bank/tests", "", nil), http.StatusOK)
		for _, c := range list.Tests {
			if c.ID == "toeic-full-1" {
				return c
			}
		}
		t.Fatal("no card for the full test")
		return store.BankTestCard{}
	}
	if c := card(); c.Form != "full" || c.Best != nil || c.BestReading == nil || *c.BestReading != 495 ||
		c.BestListening != nil || c.Attempts != 1 {
		t.Fatalf("after the reading half: %+v", c)
	}

	// The whole test, the listening all wrong: a total, which is the best.
	whole := map[string]int{}
	for id, a := range reading {
		whole[id] = a
	}
	for id, a := range listening {
		whole[id] = (a + 1) % 3
	}
	done = expect[bankResultJSON](t, finish("", whole), http.StatusOK)
	if done.Marked.Score.Listening != 5 || done.Marked.Total != 500 || len(done.Items) != len(test.Parts[0].Items)+25+13+10+30+4+15 {
		t.Fatalf("whole: %d %+v", done.Marked.Total, done.Marked.Score)
	}
	if c := card(); c.Best == nil || *c.Best != 500 || *c.BestReading != 495 || c.BestListening == nil || *c.BestListening != 5 {
		t.Fatalf("after the whole test: %+v", c)
	}
}

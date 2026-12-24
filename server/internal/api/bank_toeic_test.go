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

package api_test

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/google/uuid"

	"github.com/shadowline/server/internal/bank"
	"github.com/shadowline/server/internal/store"
)

type bankResultJSON struct {
	AttemptID int64       `json:"attemptId"`
	Level     string      `json:"level"`
	Marked    bank.Marked `json:"marked"`
	Items     []bank.Item `json:"items"`
	First     bool        `json:"first"`
}

type bankTestJSON struct {
	ID      string `json:"id"`
	Level   string `json:"level"`
	Minutes int    `json:"minutes"`
	GV      []struct {
		ID      string   `json:"id"`
		Options []string `json:"options"`
	} `json:"gv"`
	Reading struct {
		ID        string `json:"id"`
		Text      string `json:"text"`
		Questions []struct {
			ID string `json:"id"`
		} `json:"questions"`
	} `json:"reading"`
	Listening struct {
		ID     string      `json:"id"`
		ClipID *string     `json:"clipId"`
		Lines  []bank.Line `json:"lines"`
	} `json:"listening"`
	Speaking []struct {
		ID       string   `json:"id"`
		Mode     string   `json:"mode"`
		Keywords []string `json:"keywords"`
	} `json:"speaking"`
}

// The bank's tests, taken by a learner: listed by level, asked without their
// answers, marked by section on the server, kept, and the grammar mistakes
// sent to Ôn lỗi sai.
func TestABankTestIsTakenMarkedAndRemembered(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	learner := h.login("learner@example.com")

	list := expect[struct {
		Tests []store.BankTestCard `json:"tests"`
		Pass  int                  `json:"pass"`
	}](t, learner.do("GET", "/api/bank/tests", "", nil), http.StatusOK)
	if len(list.Tests) != 24+3 || list.Tests[0].ID != "a1-t1" || list.Tests[12].Level != "TOEIC" || list.Tests[0].Best != nil || list.Pass != 70 {
		t.Fatalf("the list: %+v", list)
	}

	// Asked without answers or explanations; the script is sent while there
	// is no audio for it.
	resp := learner.do("GET", "/api/bank/tests/a1-t1", "", nil)
	raw, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK || strings.Contains(string(raw), `"answer":`) || strings.Contains(string(raw), `"explain":`) ||
		strings.Contains(string(raw), `"model":`) {
		t.Fatalf("the test gives its answers away (%d): %.300s", resp.StatusCode, raw)
	}
	var test bankTestJSON
	if err := json.Unmarshal(raw, &test); err != nil {
		t.Fatal(err)
	}
	if test.Level != "A1" || len(test.GV) != 20 || len(test.Reading.Questions) != 5 || test.Reading.Text == "" ||
		test.Listening.ClipID != nil || len(test.Listening.Lines) == 0 || len(test.Speaking) != 4 {
		t.Fatalf("the test: %+v", test)
	}

	// Answered: two grammar items wrong, everything else right, one item said.
	key, err := h.store.BankAnswerKey(ctx, "a1-t1")
	if err != nil {
		t.Fatal(err)
	}
	answers := map[string]int{}
	for id, a := range key {
		answers[id] = a
	}
	answers[test.GV[0].ID] = (key[test.GV[0].ID] + 1) % 4
	answers[test.GV[1].ID] = (key[test.GV[1].ID] + 1) % 4
	attempt := uuid.NewString()
	sheet := map[string]any{"attemptKey": attempt, "answers": answers,
		"spoken": map[string]bank.Spoken{test.Speaking[0].ID: {Heard: 6, Total: 8}}}
	done := expect[bankResultJSON](t, learner.json("POST", "/api/bank/tests/a1-t1/finish", sheet), http.StatusOK)
	if !done.First || done.Marked.Sections[0].Percent != 90 || done.Marked.Sections[3].Percent != 75 ||
		done.Marked.Total != 91 || len(done.Marked.Wrong) != 2 || len(done.Items) != 26 || done.Items[0].Explain == "" {
		t.Fatalf("marked: %+v", done.Marked)
	}

	// Finished twice (a double tap, a retry): one attempt, counted once.
	again := expect[bankResultJSON](t, learner.json("POST", "/api/bank/tests/a1-t1/finish", sheet), http.StatusOK)
	if again.AttemptID != done.AttemptID || again.First || again.Marked.Total != done.Marked.Total {
		t.Fatalf("again: %+v", again)
	}
	// A second attempt the same day: kept, but no more points.
	sheet["attemptKey"] = uuid.NewString()
	second := expect[bankResultJSON](t, learner.json("POST", "/api/bank/tests/a1-t1/finish", sheet), http.StatusOK)
	if second.AttemptID == done.AttemptID || second.First {
		t.Fatalf("second: %+v", second)
	}
	var events, mistakes, misses int
	if err := h.pool.QueryRow(ctx, `select (select count(*) from learning_events where kind = 'bank_test'),
		(select count(*) from mistakes where kind = 'bank' and source = 'test'),
		(select max(misses) from mistakes where kind = 'bank')`).Scan(&events, &mistakes, &misses); err != nil {
		t.Fatal(err)
	}
	if events != 1 || mistakes != 2 || misses != 2 {
		t.Fatalf("%d events, %d mistakes, %d misses", events, mistakes, misses)
	}
	list = expect[struct {
		Tests []store.BankTestCard `json:"tests"`
		Pass  int                  `json:"pass"`
	}](t, learner.do("GET", "/api/bank/tests", "", nil), http.StatusOK)
	if list.Tests[0].Attempts != 2 || list.Tests[0].Best == nil || *list.Tests[0].Best != 91 {
		t.Fatalf("after: %+v", list.Tests[0])
	}

	// The wrong ones come back in the review, as they were asked.
	review := expect[struct {
		Items []store.Mistake `json:"items"`
	}](t, learner.do("GET", "/api/mistakes/review", "", nil), http.StatusOK)
	found := false
	for _, m := range review.Items {
		if m.Kind == "bank" && m.Item == test.GV[0].ID && len(m.Detail.Options) == 4 && m.Detail.Answer != "" && m.Detail.Explain != "" {
			found = true
		}
	}
	if !found {
		t.Fatalf("not in the review: %+v", review.Items)
	}

	// Looked back over by its owner only.
	got := expect[bankResultJSON](t, learner.do("GET", "/api/bank/attempts/"+itoa(done.AttemptID), "", nil), http.StatusOK)
	if got.Marked.Total != 91 || len(got.Items) != 26 {
		t.Fatalf("the attempt: %+v", got.Marked)
	}
	other := h.login("other@example.com")
	expectStatus(t, other.do("GET", "/api/bank/attempts/"+itoa(done.AttemptID), "", nil), http.StatusNotFound)

	// Questions the test does not have, an unknown test, no key.
	expectCode(t, learner.json("POST", "/api/bank/tests/a1-t1/finish", map[string]any{
		"attemptKey": uuid.NewString(), "answers": map[string]int{"b2-gv-001": 0}}), http.StatusBadRequest, "test.badSheet")
	expectStatus(t, learner.json("POST", "/api/bank/tests/z9-t1/finish", map[string]any{"attemptKey": uuid.NewString()}), http.StatusNotFound)
	expectCode(t, learner.json("POST", "/api/bank/tests/a1-t1/finish", map[string]any{"answers": answers}), http.StatusBadRequest, "test.badSheet")
	expectStatus(t, h.anonymous().do("GET", "/api/bank/tests", "", nil), http.StatusUnauthorized)
}

// With its audio read, a listening script is heard, not read.
func TestAListeningScriptWithAudioIsHeardNotRead(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	learner := h.login("learner@example.com")
	clip, err := h.store.CreateClip(ctx, store.NewClip{Title: "a1-ls-01", Kind: "bank"}, uuid.Nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := h.pool.Exec(ctx, `insert into bank_audio (item_id, clip_id, script_hash, voice)
		select (sections->>'listening'), $1, 'x', 'tone' from bank_tests where id = 'a1-t1'`, clip.ID); err != nil {
		t.Fatal(err)
	}
	test := expect[bankTestJSON](t, learner.do("GET", "/api/bank/tests/a1-t1", "", nil), http.StatusOK)
	if test.Listening.ClipID == nil || *test.Listening.ClipID != clip.ID.String() || len(test.Listening.Lines) != 0 {
		t.Fatalf("the listening: %+v", test.Listening)
	}
	// Not in the library.
	if found, err := h.store.Search(ctx, "a1-ls-01"); err != nil || len(found.Clips) != 0 {
		t.Fatalf("in the library: %+v %v", found.Clips, err)
	}
}

package api_test

import (
	"fmt"
	"net/http"
	"testing"
)

// Luyện theo Part: TOEIC items of one part, each checked as soon as it is
// answered, the learner's record deciding what comes next.

type practicePartJSON struct {
	Part    int `json:"part"`
	Total   int `json:"total"`
	Seen    int `json:"seen"`
	Asked   int `json:"asked"`
	Right   int `json:"right"`
	Redo    int `json:"redo"`
	SetSize int `json:"setSize"`
}

type practiceItemJSON struct {
	ID        string   `json:"id"`
	Type      string   `json:"type"`
	Part      int      `json:"part"`
	Options   []string `json:"options"`
	Questions []struct {
		ID string `json:"id"`
	} `json:"questions"`
}

type practiceJSON struct {
	ID      int64              `json:"id"`
	Part    int                `json:"part"`
	Mode    string             `json:"mode"`
	Items   []practiceItemJSON `json:"items"`
	Checked map[string]struct {
		Right int `json:"right"`
		Asked int `json:"asked"`
	} `json:"checked"`
	Done bool `json:"done"`
}

type checkedJSON struct {
	Item struct {
		ID      string `json:"id"`
		Answer  int    `json:"answer"`
		Explain string `json:"explain"`
	} `json:"item"`
	Right    int  `json:"right"`
	Asked    int  `json:"asked"`
	Done     bool `json:"done"`
	First    bool `json:"first"`
	SetRight int  `json:"setRight"`
	SetAsked int  `json:"setAsked"`
}

func practiceParts(t *testing.T, c *client) []practicePartJSON {
	t.Helper()
	return expect[struct {
		Parts []practicePartJSON `json:"parts"`
	}](t, c.do("GET", "/api/toeic-practice", "", nil), http.StatusOK).Parts
}

// answerAll checks every item of a set from its key, the items listed in
// wrong answered wrong.
func answerAll(t *testing.T, c *client, set practiceJSON, wrong map[string]bool) checkedJSON {
	t.Helper()
	key := expect[map[string]int](t, c.do("GET", fmt.Sprintf("/api/test/toeic-practice/%d/key", set.ID), "", nil), http.StatusOK)
	var last checkedJSON
	for _, it := range set.Items {
		ids := []string{it.ID}
		if len(it.Questions) > 0 {
			ids = ids[:0]
			for _, q := range it.Questions {
				ids = append(ids, q.ID)
			}
		}
		answers := map[string]int{}
		for _, id := range ids {
			answers[id] = key[id]
			if wrong[it.ID] {
				answers[id] = (key[id] + 1) % 3
			}
		}
		last = expect[checkedJSON](t, c.json("POST", fmt.Sprintf("/api/toeic-practice/%d/check", set.ID),
			map[string]any{"item": it.ID, "answers": answers}), http.StatusOK)
	}
	return last
}

func TestAPartSetChecksEachItemAndTheMissedOneComesBack(t *testing.T) {
	h := newHarness(t)
	expectStatus(t, h.anonymous().do("GET", "/api/toeic-practice", "", nil), http.StatusUnauthorized)
	learner := h.login("learner@example.com")

	parts := practiceParts(t, learner)
	if len(parts) != 7 {
		t.Fatalf("parts: %+v", parts)
	}
	for _, p := range parts {
		if p.Total == 0 || p.Seen != 0 || p.Redo != 0 {
			t.Errorf("part %d before: %+v", p.Part, p)
		}
	}
	if parts[4].SetSize != 15 || parts[6].SetSize != 8 {
		t.Errorf("set sizes: %+v %+v", parts[4], parts[6])
	}

	expectStatus(t, learner.json("POST", "/api/toeic-practice", map[string]any{"part": 8}), http.StatusBadRequest)
	expectStatus(t, learner.json("POST", "/api/toeic-practice", map[string]any{"part": 5, "mode": "best"}), http.StatusBadRequest)
	expectStatus(t, learner.json("POST", "/api/toeic-practice", map[string]any{"part": 5, "mode": "wrong"}), http.StatusConflict)

	set := expect[practiceJSON](t, learner.json("POST", "/api/toeic-practice", map[string]any{"part": 5}), http.StatusCreated)
	if set.Part != 5 || set.Mode != "new" || len(set.Items) != 15 {
		t.Fatalf("set: part %d mode %s, %d items", set.Part, set.Mode, len(set.Items))
	}
	for _, it := range set.Items {
		if it.Part != 5 || it.Type != "gv" || len(it.Options) != 4 {
			t.Fatalf("item: %+v", it)
		}
	}

	// Another learner's set is not theirs to see or check.
	other := h.login("other@example.com")
	expectStatus(t, other.do("GET", fmt.Sprintf("/api/toeic-practice/%d", set.ID), "", nil), http.StatusNotFound)

	// An item from outside the set, or an answer to another item, is refused.
	expectStatus(t, learner.json("POST", fmt.Sprintf("/api/toeic-practice/%d/check", set.ID),
		map[string]any{"item": "toeic-p5-999", "answers": map[string]int{}}), http.StatusBadRequest)
	expectStatus(t, learner.json("POST", fmt.Sprintf("/api/toeic-practice/%d/check", set.ID),
		map[string]any{"item": set.Items[0].ID, "answers": map[string]int{set.Items[1].ID: 0}}), http.StatusBadRequest)

	missed := set.Items[0].ID
	key := expect[map[string]int](t, learner.do("GET", fmt.Sprintf("/api/test/toeic-practice/%d/key", set.ID), "", nil), http.StatusOK)
	first := expect[checkedJSON](t, learner.json("POST", fmt.Sprintf("/api/toeic-practice/%d/check", set.ID),
		map[string]any{"item": missed, "answers": map[string]int{missed: (key[missed] + 1) % 4}}), http.StatusOK)
	if first.Right != 0 || first.Asked != 1 || first.Done || first.Item.Explain == "" || first.Item.Answer != key[missed] {
		t.Fatalf("first check: %+v", first)
	}
	expectStatus(t, learner.json("POST", fmt.Sprintf("/api/toeic-practice/%d/check", set.ID),
		map[string]any{"item": missed, "answers": map[string]int{missed: key[missed]}}), http.StatusConflict)

	// A reload picks the set up where it was.
	again := expect[practiceJSON](t, learner.do("GET", fmt.Sprintf("/api/toeic-practice/%d", set.ID), "", nil), http.StatusOK)
	if len(again.Items) != 15 || len(again.Checked) != 1 || again.Checked[missed].Asked != 1 || again.Done {
		t.Fatalf("reloaded: %d items, %+v", len(again.Items), again.Checked)
	}

	rest := set
	rest.Items = set.Items[1:]
	last := answerAll(t, learner, rest, nil)
	if !last.Done || !last.First || last.SetRight != 14 || last.SetAsked != 15 {
		t.Fatalf("last check: %+v", last)
	}
	if p := expect[struct {
		Points int `json:"points"`
	}](t, learner.do("GET", "/api/today", "", nil), http.StatusOK).Points; p != 5 {
		t.Errorf("points today: %d", p)
	}

	parts = practiceParts(t, learner)
	if p := parts[4]; p.Seen != 15 || p.Asked != 15 || p.Right != 14 || p.Redo != 1 {
		t.Fatalf("part 5 after: %+v", p)
	}

	// The missed item is in Ôn lỗi sai, from part practice.
	review := expect[struct {
		Items []struct {
			Item   string `json:"item"`
			Source string `json:"source"`
		} `json:"items"`
	}](t, learner.do("GET", "/api/mistakes/review", "", nil), http.StatusOK)
	if len(review.Items) != 1 || review.Items[0].Item != missed || review.Items[0].Source != "toeic_part" {
		t.Fatalf("review: %+v", review.Items)
	}

	// The next new set has none of the first; redoing brings back the missed
	// one alone, and answering it right clears it. The day's points are paid.
	next := expect[practiceJSON](t, learner.json("POST", "/api/toeic-practice", map[string]any{"part": 5}), http.StatusCreated)
	seen := map[string]bool{}
	for _, it := range set.Items {
		seen[it.ID] = true
	}
	for _, it := range next.Items {
		if seen[it.ID] {
			t.Fatalf("%s drawn twice", it.ID)
		}
	}
	redo := expect[practiceJSON](t, learner.json("POST", "/api/toeic-practice", map[string]any{"part": 5, "mode": "wrong"}), http.StatusCreated)
	if len(redo.Items) != 1 || redo.Items[0].ID != missed {
		t.Fatalf("redo: %+v", redo.Items)
	}
	if done := answerAll(t, learner, redo, nil); !done.Done || done.First || done.SetRight != 1 {
		t.Fatalf("redo done: %+v", done)
	}
	if p := practiceParts(t, learner)[4]; p.Redo != 0 || p.Seen != 15 || p.Asked != 16 {
		t.Fatalf("part 5 after the redo: %+v", p)
	}
	expectStatus(t, learner.json("POST", "/api/toeic-practice", map[string]any{"part": 5, "mode": "wrong"}), http.StatusConflict)
}

func TestEveryPartDrawsASetOfItsOwn(t *testing.T) {
	h := newHarness(t)
	learner := h.login("learner@example.com")
	sizes := map[int]int{1: 6, 2: 10, 3: 3, 4: 3, 5: 15, 6: 2}
	for part := 1; part <= 7; part++ {
		set := expect[practiceJSON](t, learner.json("POST", "/api/toeic-practice", map[string]any{"part": part}), http.StatusCreated)
		questions := 0
		for _, it := range set.Items {
			if it.Part != part {
				t.Fatalf("part %d drew %s of part %d", part, it.ID, it.Part)
			}
			if n := len(it.Questions); n > 0 {
				questions += n
			} else {
				questions++
			}
		}
		if want, ok := sizes[part]; ok && len(set.Items) != want {
			t.Errorf("part %d: %d items", part, len(set.Items))
		}
		if part == 7 && questions < 8 {
			t.Errorf("part 7: %d questions", questions)
		}
		// Parts 3 to 7 ask questions about each item; 1 and 2 are heard, their
		// options only letters.
		if part <= 2 && set.Items[0].Options[0] != "A" {
			t.Errorf("part %d shows its options: %v", part, set.Items[0].Options)
		}
		if done := answerAll(t, learner, set, map[string]bool{set.Items[0].ID: true}); !done.Done || done.SetRight != questions-len(questionsOf(set.Items[0])) {
			t.Errorf("part %d done: %+v of %d", part, done, questions)
		}
	}
	// Only the part 5 item answered wrong goes to Ôn lỗi sai; every part keeps
	// one to redo.
	for _, p := range practiceParts(t, learner) {
		if p.Redo != 1 {
			t.Errorf("part %d: %d to redo", p.Part, p.Redo)
		}
	}
}

func questionsOf(it practiceItemJSON) []string {
	if len(it.Questions) == 0 {
		return []string{it.ID}
	}
	out := make([]string, len(it.Questions))
	for i, q := range it.Questions {
		out[i] = q.ID
	}
	return out
}

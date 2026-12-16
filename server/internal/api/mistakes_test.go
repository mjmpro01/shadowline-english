package api_test

import (
	"context"
	"net/http"
	"strconv"
	"testing"
	"time"
)

// Ôn lỗi sai: mistakes from a lesson's quiz, the day's words, a duel and a
// dictation come together in one review, spaced out until each is learned.

type mistakeJSON struct {
	ID     int64  `json:"id"`
	Kind   string `json:"kind"`
	Item   string `json:"item"`
	Source string `json:"source"`
	Detail struct {
		MeaningVi string  `json:"meaningVi"`
		IPA       string  `json:"ipa"`
		Example   string  `json:"example"`
		Vi        string  `json:"vi"`
		ClipID    *string `json:"clipId"`
	} `json:"detail"`
	Misses     int        `json:"misses"`
	Streak     int        `json:"streak"`
	DueAt      time.Time  `json:"dueAt"`
	ResolvedAt *time.Time `json:"resolvedAt"`
}

type reviewJSON struct {
	Items  []mistakeJSON `json:"items"`
	Extras []struct {
		Word      string `json:"word"`
		MeaningVi string `json:"meaningVi"`
	} `json:"extras"`
	Due         int `json:"due"`
	Open        int `json:"open"`
	LearnedWeek int `json:"learnedWeek"`
}

type reviewDoneJSON struct {
	Learned int  `json:"learned"`
	Right   int  `json:"right"`
	Total   int  `json:"total"`
	Due     int  `json:"due"`
	First   bool `json:"first"`
}

func mistakeReview(t *testing.T, c *client) reviewJSON {
	t.Helper()
	return expect[reviewJSON](t, c.do("GET", "/api/mistakes/review", "", nil), http.StatusOK)
}

// dueAgain brings a learner's mistakes back now, as if their days had passed.
func (h *harness) dueAgain(t *testing.T, email string) {
	t.Helper()
	if _, err := h.pool.Exec(context.Background(), `update mistakes set due_at = now() - interval '1 minute'
		where user_id = $1 and resolved_at is null`, h.userID(t, email)); err != nil {
		t.Fatal(err)
	}
}

func TestALessonsWrongAnswersComeBackUntilLearned(t *testing.T) {
	h := newHarness(t)
	expectStatus(t, h.anonymous().do("GET", "/api/mistakes/review", "", nil), http.StatusUnauthorized)
	c := h.login("mistakes@example.com")
	expectStatus(t, c.json("PUT", "/api/path/start", map[string]any{"stage": "zero"}), http.StatusOK)
	lesson := expect[struct {
		Entries []struct {
			Word      string `json:"word"`
			MeaningVi string `json:"meaningVi"`
		} `json:"entries"`
		Dialogue struct {
			Lines []struct {
				En string `json:"en"`
				Vi string `json:"vi"`
			} `json:"lines"`
		} `json:"dialogue"`
	}](t, c.do("GET", "/api/path/lessons/zero-01", "", nil), http.StatusOK)

	// Nothing to review yet.
	if r := mistakeReview(t, c); len(r.Items) != 0 || r.Due != 0 {
		t.Fatalf("before any mistake: %+v", r)
	}

	// A failed attempt: a word and a line missed, and a word not in the
	// lesson, which is not kept.
	wrong := []map[string]any{
		{"kind": "meaning", "item": lesson.Entries[0].Word},
		{"kind": "line", "item": lesson.Dialogue.Lines[1].En},
		{"kind": "meaning", "item": "xylophone"},
		{"kind": "say", "item": lesson.Entries[1].Word},
	}
	expect[lessonFinishJSON](t, c.json("POST", "/api/path/lessons/zero-01/finish", map[string]any{"score": 40, "wrong": wrong}), http.StatusOK)
	r := mistakeReview(t, c)
	if len(r.Items) != 2 || r.Due != 2 || r.Open != 2 || len(r.Extras) < 8 {
		t.Fatalf("after a failed lesson: %+v", r)
	}
	var word, line mistakeJSON
	for _, m := range r.Items {
		if m.Kind == "meaning" {
			word = m
		} else {
			line = m
		}
	}
	if word.Item != lesson.Entries[0].Word || word.Detail.MeaningVi != lesson.Entries[0].MeaningVi || word.Source != "path" ||
		line.Item != lesson.Dialogue.Lines[1].En || line.Detail.Vi != lesson.Dialogue.Lines[1].Vi {
		t.Fatalf("what was kept: %+v / %+v", word, line)
	}

	// Missed again in a passed attempt: the same item, missed twice, first.
	expect[lessonFinishJSON](t, c.json("POST", "/api/path/lessons/zero-01/finish", map[string]any{
		"score": 90, "wrong": []map[string]any{{"kind": "meaning", "item": lesson.Entries[0].Word}},
	}), http.StatusOK)
	r = mistakeReview(t, c)
	if len(r.Items) != 2 || r.Items[0].Item != lesson.Entries[0].Word || r.Items[0].Misses != 2 {
		t.Fatalf("missed twice comes first: %+v", r.Items)
	}

	// The Today card counts them.
	today := expect[struct {
		MistakesDue int `json:"mistakesDue"`
		Points      int `json:"points"`
	}](t, c.do("GET", "/api/today", "", nil), http.StatusOK)
	if today.MistakesDue != 2 {
		t.Fatalf("today: %+v", today)
	}

	// Someone else's item is refused.
	other := h.login("other@example.com")
	expectStatus(t, other.json("POST", "/api/mistakes/review", map[string]any{"results": []map[string]any{{"id": word.ID, "right": true}}}), http.StatusBadRequest)

	// The word right, the line wrong: the word comes back in a day, the
	// line tomorrow. The day's first review counts once.
	done := expect[reviewDoneJSON](t, c.json("POST", "/api/mistakes/review", map[string]any{"results": []map[string]any{
		{"id": word.ID, "right": true}, {"id": line.ID, "right": false},
	}}), http.StatusOK)
	if done.Right != 1 || done.Total != 2 || done.Learned != 0 || done.Due != 0 || !done.First {
		t.Fatalf("first review: %+v", done)
	}
	after := expect[struct {
		Points int `json:"points"`
	}](t, c.do("GET", "/api/today", "", nil), http.StatusOK)
	if after.Points != today.Points+5 {
		t.Fatalf("points: %d then %d", today.Points, after.Points)
	}
	// Not due now: answering it again is refused.
	expectStatus(t, c.json("POST", "/api/mistakes/review", map[string]any{"results": []map[string]any{{"id": word.ID, "right": true}}}), http.StatusBadRequest)
	list := expect[struct {
		Items []mistakeJSON `json:"items"`
	}](t, c.do("GET", "/api/mistakes", "", nil), http.StatusOK).Items
	for _, m := range list {
		wait := time.Until(m.DueAt)
		switch m.ID {
		case word.ID:
			if m.Streak != 1 || wait < 23*time.Hour || wait > 25*time.Hour {
				t.Fatalf("the word: %+v (%v)", m, wait)
			}
		case line.ID:
			if m.Streak != 0 || m.Misses != 2 || wait <= 0 || wait > 25*time.Hour {
				t.Fatalf("the line: %+v (%v)", m, wait)
			}
		}
	}

	// Right twice more, days apart: learned, and gone from the review.
	for i := 0; i < 2; i++ {
		h.dueAgain(t, "mistakes@example.com")
		done = expect[reviewDoneJSON](t, c.json("POST", "/api/mistakes/review", map[string]any{"results": []map[string]any{
			{"id": word.ID, "right": true},
		}}), http.StatusOK)
		if done.First {
			t.Fatalf("the day's second review counted again")
		}
	}
	if done.Learned != 1 {
		t.Fatalf("third right: %+v", done)
	}
	r = mistakeReview(t, c)
	if len(r.Items) != 1 || r.Items[0].ID != line.ID || r.Open != 1 || r.LearnedWeek != 1 {
		t.Fatalf("after learning the word: %+v", r)
	}

	// Missed in a lesson again later: back to the review, from the start.
	expect[lessonFinishJSON](t, c.json("POST", "/api/path/lessons/zero-01/finish", map[string]any{
		"score": 90, "wrong": []map[string]any{{"kind": "meaning", "item": lesson.Entries[0].Word}},
	}), http.StatusOK)
	if r = mistakeReview(t, c); r.Open != 2 {
		t.Fatalf("missed again: %+v", r)
	}

	// Set aside by hand.
	expectStatus(t, c.do("DELETE", "/api/mistakes/99999", "", nil), http.StatusNotFound)
	expectStatus(t, other.do("DELETE", "/api/mistakes/"+itoa(line.ID), "", nil), http.StatusNotFound)
	expectStatus(t, c.do("DELETE", "/api/mistakes/"+itoa(line.ID), "", nil), http.StatusNoContent)
	if r = mistakeReview(t, c); r.Open != 1 {
		t.Fatalf("after setting one aside: %+v", r)
	}
}

func TestMistakesAreGatheredFromAcrossTheApp(t *testing.T) {
	h := newHarness(t)

	// A word of the day answered wrong.
	learner := h.login("gather@example.com")
	expect[map[string]any](t, learner.json("PUT", "/api/daily-words/prefs", map[string]any{"perDay": 5, "level": "A1"}), http.StatusOK)
	day := expect[dailyJSON](t, learner.do("GET", "/api/daily-words", "", nil), http.StatusOK)
	results := []map[string]any{}
	for i, w := range day.Words {
		results = append(results, map[string]any{"word": w.Word, "right": i != 2})
	}
	expectStatus(t, learner.json("POST", "/api/daily-words/finish", map[string]any{"results": results}), http.StatusOK)
	r := mistakeReview(t, learner)
	if len(r.Items) != 1 || r.Items[0].Kind != "meaning" || r.Items[0].Item != day.Words[2].Word || r.Items[0].Source != "daily" ||
		r.Items[0].Detail.MeaningVi == "" || r.Items[0].Detail.Example == "" {
		t.Fatalf("from the day's words: %+v", r.Items)
	}
	// The day's dictation: real words kept for spelling, the rest not.
	expectStatus(t, learner.json("POST", "/api/daily-words/dictation", map[string]any{
		"right": 3, "total": 5, "missed": []string{"Beautiful,", "a", "x<y", "remember"},
	}), http.StatusOK)
	spell := map[string]bool{}
	for _, m := range mistakeReview(t, learner).Items {
		if m.Kind == "spell" {
			spell[m.Item] = true
		}
	}
	if len(spell) != 2 || !spell["beautiful"] || !spell["remember"] {
		t.Fatalf("spelling kept: %v", spell)
	}

	// A word missed in a duel.
	fighter, id := h.fighter(t, "duel-miss@example.com")
	d := h.startDuel(t, fighter, 1)
	asked := h.key(t, id)
	turn, _ := h.answer(t, fighter, d, "certainly not "+asked)
	if turn.Right {
		t.Fatal("a wrong answer was right")
	}
	r = mistakeReview(t, fighter)
	if len(r.Items) != 1 || r.Items[0].Source != "duel" || r.Items[0].Kind != "meaning" || r.Items[0].Detail.MeaningVi == "" {
		t.Fatalf("from a duel: %+v", r.Items)
	}

	// An episode's dictation.
	admin := h.login("admin@example.com")
	clips := anEpisode(t, h, admin)
	writer := h.login("writer@example.com")
	expectStatus(t, writer.json("POST", "/api/dictations", map[string]any{
		"firstClipId": clips[0].ID,
		"clipIds":     []string{clips[0].ID},
		"total":       10,
		"right":       8,
		"errors":      map[string]int{"unknownWord": 2},
		"missed":      []string{"weather", "tomorrow"},
	}), http.StatusCreated)
	r = mistakeReview(t, writer)
	if len(r.Items) != 2 || r.Items[0].Kind != "spell" || r.Items[0].Source != "dictation" || r.Items[0].Detail.ClipID == nil {
		t.Fatalf("from a dictation: %+v", r.Items)
	}
}

func itoa(n int64) string { return strconv.FormatInt(n, 10) }

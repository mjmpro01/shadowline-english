package api_test

import (
	"context"
	"net/http"
	"sync"
	"testing"
	"time"

	"github.com/shadowline/server/internal/store"
)

// "Từ mới hôm nay": a few new words from the word bank each day, learned and
// then put in the learner's vocabulary.

type dailyWordJSON struct {
	Word      string `json:"word"`
	Level     string `json:"level"`
	Rank      int    `json:"rank"`
	MeaningVi string `json:"meaningVi"`
	Example   string `json:"example"`
	ExampleVi string `json:"exampleVi"`
}

type dailyJSON struct {
	Day      string          `json:"day"`
	PerDay   int             `json:"perDay"`
	Level    string          `json:"level"`
	Chosen   bool            `json:"chosen"`
	Finished bool            `json:"finished"`
	Words    []dailyWordJSON `json:"words"`
	Extras   []struct {
		Word      string `json:"word"`
		MeaningVi string `json:"meaningVi"`
	} `json:"extras"`
	Left int `json:"left"`
}

func TestDailyWordsAreChosenOnceADayFromTheLevelUp(t *testing.T) {
	h := newHarness(t)
	expectStatus(t, h.anonymous().do("GET", "/api/daily-words", "", nil), http.StatusUnauthorized)
	learner := h.login("learner@example.com")

	// Until the learner has said how many, nothing is drawn.
	first := expect[dailyJSON](t, learner.do("GET", "/api/daily-words", "", nil), http.StatusOK)
	if first.Chosen || len(first.Words) != 0 || first.PerDay != 10 || first.Level != "A1" {
		t.Fatalf("before choosing: %+v", first)
	}
	for _, bad := range []map[string]any{{"perDay": 7, "level": "A1"}, {"perDay": 5, "level": "C1"}} {
		expectStatus(t, learner.json("PUT", "/api/daily-words/prefs", bad), http.StatusBadRequest)
	}
	expect[map[string]any](t, learner.json("PUT", "/api/daily-words/prefs", map[string]any{"perDay": 5, "level": "a2"}), http.StatusOK)

	// Drawn at once by several requests, still one set.
	var wg sync.WaitGroup
	got := make([]dailyJSON, 4)
	for i := range got {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			got[i] = expect[dailyJSON](t, learner.do("GET", "/api/daily-words", "", nil), http.StatusOK)
		}(i)
	}
	wg.Wait()
	day := got[0]
	if len(day.Words) != 5 || !day.Chosen || day.Finished {
		t.Fatalf("today: %+v", day)
	}
	for i, w := range day.Words {
		if w.Level != "A2" || w.MeaningVi == "" || w.Example == "" {
			t.Errorf("word %d: %+v", i, w)
		}
		if i > 0 && w.Rank < day.Words[i-1].Rank {
			t.Errorf("not in rank order: %+v", day.Words)
		}
	}
	for _, g := range got[1:] {
		for i := range g.Words {
			if g.Words[i].Word != day.Words[i].Word {
				t.Fatalf("a second draw: %v vs %v", g.Words, day.Words)
			}
		}
	}
	if len(day.Extras) != 8 {
		t.Errorf("extras: %d", len(day.Extras))
	}
	for _, e := range day.Extras {
		for _, w := range day.Words {
			if e.Word == w.Word {
				t.Errorf("an extra is one of today's: %s", e.Word)
			}
		}
	}

	// A change of mind applies tomorrow.
	expect[map[string]any](t, learner.json("PUT", "/api/daily-words/prefs", map[string]any{"perDay": 10, "level": "A2"}), http.StatusOK)
	if again := expect[dailyJSON](t, learner.do("GET", "/api/daily-words", "", nil), http.StatusOK); len(again.Words) != 5 {
		t.Fatalf("today's set changed: %d", len(again.Words))
	}

	// Tomorrow: ten new words, none of today's, none already collected.
	user := h.userID(t, "learner@example.com")
	ctx := context.Background()
	if _, err := h.store.CreateVocabWord(ctx, user, store.NewVocabWord{Word: "eat"}); err != nil {
		t.Fatal(err)
	}
	if _, err := h.store.SetDailyPrefs(ctx, user, 10, "A1"); err != nil {
		t.Fatal(err)
	}
	tomorrow, err := h.store.DailyWords(ctx, user, time.Now().Add(24*time.Hour))
	if err != nil {
		t.Fatal(err)
	}
	if len(tomorrow.Words) != 10 || tomorrow.Words[0].Level != "A1" {
		t.Fatalf("tomorrow: %+v", tomorrow.Words)
	}
	for _, w := range tomorrow.Words {
		if w.Word == "eat" {
			t.Error("a collected word was given")
		}
		for _, d := range day.Words {
			if w.Word == d.Word {
				t.Errorf("%s was given twice", w.Word)
			}
		}
	}
}

func TestFinishingTheDayPutsTheWordsInVocabularyOnce(t *testing.T) {
	h := newHarness(t)
	learner := h.login("learner@example.com")
	expect[map[string]any](t, learner.json("PUT", "/api/daily-words/prefs", map[string]any{"perDay": 5, "level": "A1"}), http.StatusOK)
	day := expect[dailyJSON](t, learner.do("GET", "/api/daily-words", "", nil), http.StatusOK)
	if len(day.Words) != 5 {
		t.Fatalf("words: %+v", day.Words)
	}

	today := expect[struct {
		Points     int `json:"points"`
		DailyWords struct {
			Count    int  `json:"count"`
			Finished bool `json:"finished"`
		} `json:"dailyWords"`
	}](t, learner.do("GET", "/api/today", "", nil), http.StatusOK)
	if today.DailyWords.Count != 5 || today.DailyWords.Finished {
		t.Fatalf("today before: %+v", today.DailyWords)
	}

	// A word that is not today's is refused, and nothing is kept.
	expectStatus(t, learner.json("POST", "/api/daily-words/finish", map[string]any{
		"results": []map[string]any{{"word": day.Words[0].Word, "right": true}, {"word": "zebra", "right": true}},
	}), http.StatusBadRequest)

	results := []map[string]any{
		{"word": day.Words[0].Word, "known": true},
		{"word": day.Words[1].Word, "right": true},
		{"word": day.Words[2].Word, "right": false},
		{"word": day.Words[3].Word, "right": true},
		{"word": day.Words[4].Word, "right": true},
	}
	done := expect[struct {
		Added int  `json:"added"`
		First bool `json:"first"`
	}](t, learner.json("POST", "/api/daily-words/finish", map[string]any{"results": results}), http.StatusOK)
	if done.Added != 5 || !done.First {
		t.Fatalf("finish: %+v", done)
	}
	again := expect[struct {
		First bool `json:"first"`
	}](t, learner.json("POST", "/api/daily-words/finish", map[string]any{"results": results}), http.StatusOK)
	if again.First {
		t.Fatal("finished twice")
	}

	after := expect[struct {
		Points     int `json:"points"`
		VocabDue   int `json:"vocabDue"`
		DailyWords struct {
			Finished bool `json:"finished"`
		} `json:"dailyWords"`
	}](t, learner.do("GET", "/api/today", "", nil), http.StatusOK)
	if after.Points != 5 || !after.DailyWords.Finished || after.VocabDue != 1 {
		t.Fatalf("today after: %+v", after)
	}
	if !expect[dailyJSON](t, learner.do("GET", "/api/daily-words", "", nil), http.StatusOK).Finished {
		t.Error("the day does not read as finished")
	}

	vocab := expect[[]vocabJSON](t, learner.do("GET", "/api/vocab", "", nil), http.StatusOK)
	byWord := map[string]vocabJSON{}
	for _, v := range vocab {
		byWord[v.Word] = v
	}
	if len(byWord) != 5 {
		t.Fatalf("vocabulary: %+v", vocab)
	}
	known, right, wrong := byWord[day.Words[0].Word], byWord[day.Words[1].Word], byWord[day.Words[2].Word]
	if known.Status != "known" || known.IntervalDays != 120 {
		t.Errorf("known: %+v", known)
	}
	due := func(v vocabJSON) time.Time {
		at, err := time.Parse(time.RFC3339Nano, v.DueAt)
		if err != nil {
			t.Fatalf("%s due %q: %v", v.Word, v.DueAt, err)
		}
		return at
	}
	if right.IntervalDays != 1 || !due(right).After(time.Now()) {
		t.Errorf("right: %+v", right)
	}
	if due(wrong).After(time.Now()) {
		t.Errorf("wrong is not due: %+v", wrong)
	}
	// The card keeps the bank's Vietnamese meaning, not the gloss.
	if right.Meaning != day.Words[1].MeaningVi {
		t.Errorf("meaning %q, want %q", right.Meaning, day.Words[1].MeaningVi)
	}
}

func TestTheBankUsedUpGivesNoWords(t *testing.T) {
	h := newHarness(t)
	learner := h.login("learner@example.com")
	ctx := context.Background()
	user := h.userID(t, "learner@example.com")
	if _, err := h.pool.Exec(ctx, `
		insert into vocab_words (user_id, word) select $1, word from wordbank`, user); err != nil {
		t.Fatal(err)
	}
	expect[map[string]any](t, learner.json("PUT", "/api/daily-words/prefs", map[string]any{"perDay": 5, "level": "A1"}), http.StatusOK)
	day := expect[dailyJSON](t, learner.do("GET", "/api/daily-words", "", nil), http.StatusOK)
	if len(day.Words) != 0 || day.Left != 0 {
		t.Fatalf("used up: %+v", day)
	}
}

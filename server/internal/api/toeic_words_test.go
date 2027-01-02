package api_test

import (
	"context"
	"net/http"
	"testing"

	"github.com/shadowline/server/internal/db"
)

// "Từ vựng TOEIC": business words by topic, learnt ten at a time into the
// notebook.

type toeicCardJSON struct {
	Topic   string `json:"topic"`
	Total   int    `json:"total"`
	Started int    `json:"started"`
	Known   int    `json:"known"`
	Due     int    `json:"due"`
}

type toeicTopicJSON struct {
	toeicCardJSON
	Words []struct {
		Word      string `json:"word"`
		MeaningVi string `json:"meaningVi"`
		Example   string `json:"example"`
		Status    string `json:"status"`
	} `json:"words"`
	Next   []dailyWordJSON `json:"next"`
	Extras []struct {
		Word string `json:"word"`
	} `json:"extras"`
	FinishedToday bool `json:"finishedToday"`
}

type toeicTopicsJSON struct {
	Topics  []toeicCardJSON `json:"topics"`
	SetSize int             `json:"setSize"`
}

func TestATOEICSetGoesIntoTheNotebookAndTheNextSetMovesOn(t *testing.T) {
	h := newHarness(t)
	expectStatus(t, h.anonymous().do("GET", "/api/toeic-words", "", nil), http.StatusUnauthorized)
	learner := h.login("learner@example.com")

	list := expect[toeicTopicsJSON](t, learner.do("GET", "/api/toeic-words", "", nil), http.StatusOK)
	if len(list.Topics) != len(db.ToeicTopics) || list.Topics[0].Topic != "office" || list.SetSize != 10 {
		t.Fatalf("topics: %+v", list)
	}
	for _, c := range list.Topics {
		if c.Total < db.MinToeicWordsPerTopic || c.Started != 0 {
			t.Errorf("%s before: %+v", c.Topic, c)
		}
	}
	expectStatus(t, learner.do("GET", "/api/toeic-words/gardening", "", nil), http.StatusNotFound)

	// A word the learner has already, from anywhere, is not taught again.
	user := h.userID(t, "learner@example.com")
	ctx := context.Background()
	var firstWord string
	if err := h.pool.QueryRow(ctx, `select word from toeic_words where topic = 'shipping' order by position limit 1`).
		Scan(&firstWord); err != nil {
		t.Fatal(err)
	}
	if _, err := h.pool.Exec(ctx, `insert into vocab_words (user_id, word) values ($1, $2)`, user, firstWord); err != nil {
		t.Fatal(err)
	}

	topic := expect[toeicTopicJSON](t, learner.do("GET", "/api/toeic-words/shipping", "", nil), http.StatusOK)
	size := 0
	for _, c := range list.Topics {
		if c.Topic == "shipping" {
			size = c.Total
		}
	}
	if len(topic.Words) != size || len(topic.Next) != 10 || topic.Started != 1 || topic.FinishedToday {
		t.Fatalf("shipping: %d words, %d next, %+v", len(topic.Words), len(topic.Next), topic.toeicCardJSON)
	}
	if topic.Words[0].Word != firstWord || topic.Words[0].Status != "learning" || topic.Next[0].Word == firstWord {
		t.Fatalf("the word in the notebook: %+v, next %s", topic.Words[0], topic.Next[0].Word)
	}
	if len(topic.Extras) != size-10 {
		t.Errorf("%d extras", len(topic.Extras))
	}
	for _, w := range topic.Next {
		if w.MeaningVi == "" || w.Example == "" {
			t.Errorf("next word: %+v", w)
		}
	}

	results := make([]map[string]any, len(topic.Next))
	for i, w := range topic.Next {
		results[i] = map[string]any{"word": w.Word, "known": i == 0, "right": i != 1}
	}
	// A word of another topic is refused, and nothing is kept.
	var office string
	if err := h.pool.QueryRow(ctx, `select word from toeic_words where topic = 'office' limit 1`).Scan(&office); err != nil {
		t.Fatal(err)
	}
	expectStatus(t, learner.json("POST", "/api/toeic-words/shipping/finish", map[string]any{
		"results": []map[string]any{{"word": topic.Next[0].Word, "right": true}, {"word": office, "right": true}},
	}), http.StatusBadRequest)
	expectStatus(t, learner.json("POST", "/api/toeic-words/shipping/finish", map[string]any{"results": []any{}}),
		http.StatusBadRequest)
	expectStatus(t, learner.json("POST", "/api/toeic-words/gardening/finish", map[string]any{"results": results}),
		http.StatusNotFound)

	done := expect[struct {
		Added int  `json:"added"`
		First bool `json:"first"`
	}](t, learner.json("POST", "/api/toeic-words/shipping/finish", map[string]any{"results": results}), http.StatusOK)
	if done.Added != 10 || !done.First {
		t.Fatalf("finish: %+v", done)
	}
	today := expect[struct {
		Points int `json:"points"`
	}](t, learner.do("GET", "/api/today", "", nil), http.StatusOK)
	if today.Points != 5 {
		t.Errorf("points today: %d", today.Points)
	}
	// A second set the same day adds its words and counts nothing more.
	after := expect[toeicTopicJSON](t, learner.do("GET", "/api/toeic-words/shipping", "", nil), http.StatusOK)
	if after.Started != 11 || after.Known != 1 || !after.FinishedToday || len(after.Next) != 10 {
		t.Fatalf("after: %+v, %d next", after.toeicCardJSON, len(after.Next))
	}
	for _, w := range after.Next {
		for _, old := range topic.Next {
			if w.Word == old.Word {
				t.Fatalf("%s taught twice", w.Word)
			}
		}
	}
	again := expect[struct {
		First bool `json:"first"`
	}](t, learner.json("POST", "/api/toeic-words/shipping/finish", map[string]any{
		"results": []map[string]any{{"word": after.Next[0].Word, "right": true}},
	}), http.StatusOK)
	if again.First {
		t.Error("a second set counted")
	}
	if p := expect[struct {
		Points int `json:"points"`
	}](t, learner.do("GET", "/api/today", "", nil), http.StatusOK).Points; p != 5 {
		t.Errorf("points after two sets: %d", p)
	}

	// The wrong word is in Ôn lỗi sai, from a TOEIC set; the cards keep the
	// word bank's meaning.
	review := mistakeReview(t, learner)
	if len(review.Items) != 1 || review.Items[0].Item != topic.Next[1].Word || review.Items[0].Source != "toeic" ||
		review.Items[0].Kind != "meaning" {
		t.Fatalf("review: %+v", review.Items)
	}
	vocab := expect[[]vocabJSON](t, learner.do("GET", "/api/vocab", "", nil), http.StatusOK)
	byWord := map[string]vocabJSON{}
	for _, v := range vocab {
		byWord[v.Word] = v
	}
	if v := byWord[topic.Next[2].Word]; v.Meaning != topic.Next[2].MeaningVi || v.IntervalDays != 1 {
		t.Errorf("card: %+v", v)
	}
	list = expect[toeicTopicsJSON](t, learner.do("GET", "/api/toeic-words", "", nil), http.StatusOK)
	for _, c := range list.Topics {
		if c.Topic == "shipping" && (c.Started != 12 || c.Known != 1 || c.Due < 2) {
			t.Errorf("shipping card: %+v", c)
		}
	}
}

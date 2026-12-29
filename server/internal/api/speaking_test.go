package api_test

import (
	"bytes"
	"context"
	"net/http"
	"strings"
	"testing"
)

// Luyện nói: the learner answers out loud, the worker writes down what it
// heard, and the answer is marked — a text read aloud on the words heard, the
// rest by the tutor.

type speakingJSON struct {
	ID         string  `json:"id"`
	Kind       string  `json:"kind"`
	Title      string  `json:"title"`
	Status     string  `json:"status"`
	Error      string  `json:"error"`
	Score      *int    `json:"score"`
	Prompt     string  `json:"prompt"`
	Seconds    float64 `json:"seconds"`
	Transcript string  `json:"transcript"`
	Feedback   *struct {
		Level string `json:"level"`
	} `json:"feedback"`
}

const heardOnPhoto = "I see a man sell many fruit. He is behind the table."

const photoMarks = `{"scores": {"task": 3, "grammar": 2, "vocabulary": 3, "organisation": 2}, "level": "A2",
	"summary": "Tả đúng ảnh nhưng còn ngắn.", "strengths": ["Đúng nội dung"],
	"corrections": [{"original": "I see a man sell many fruit.", "corrected": "I see a man selling a lot of fruit.", "why": "see + người + V-ing.", "vi": "Tôi thấy một người đàn ông bán nhiều trái cây."}],
	"improved": "This picture shows a fruit stall.", "tips": ["Nói thêm về hậu cảnh"]}`

func recordAnswer(t *testing.T, c *client, task string) speakingJSON {
	t.Helper()
	return expect[speakingJSON](t, c.do("POST", "/api/speaking?task="+task, "audio/webm", bytes.NewReader(silentWAV(1))), http.StatusCreated)
}

// hear is what the worker leaves on an answer it has listened to.
func (h *harness) hear(t *testing.T, id, transcript, words string) {
	t.Helper()
	var w any
	if words != "" {
		w = words
	}
	if _, err := h.pool.Exec(context.Background(),
		`update speakings set status = 'heard', seconds = 12.5, transcript = $2, words = $3 where id = $1`, id, transcript, w); err != nil {
		t.Fatal(err)
	}
}

func (h *harness) count(t *testing.T, query string) int {
	t.Helper()
	var n int
	if err := h.pool.QueryRow(context.Background(), query).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestAPhotoIsDescribedHeardAndMarked(t *testing.T) {
	h := newHarness(t)
	fake := withTutor(t, h, 0)
	learner := h.login("learner@example.com")

	raw := learner.do("GET", "/api/speaking", "", nil)
	listed := expect[struct {
		Tasks     []map[string]any `json:"tasks"`
		Speakings []speakingJSON   `json:"speakings"`
	}](t, raw, http.StatusOK)
	if len(listed.Tasks) < 10 || len(listed.Speakings) != 0 {
		t.Fatalf("listed %+v", listed)
	}
	for _, task := range listed.Tasks {
		if _, told := task["shows"]; told || task["Shows"] != nil {
			t.Fatalf("the app is told the answer: %+v", task)
		}
	}

	answer := recordAnswer(t, learner, "photo-market")
	if answer.Status != "pending" || answer.Score != nil || answer.Kind != "photo" {
		t.Fatalf("recorded %+v", answer)
	}
	mark := "/api/speaking/" + answer.ID + "/mark"
	expectCode(t, learner.json("POST", mark, map[string]string{"locale": "vi"}), http.StatusConflict, "speaking.busy")

	h.hear(t, answer.ID, heardOnPhoto, "")

	// Garbled marks keep the answer, to be marked again without recording it.
	fake.answer = []string{"Nice photo!"}
	expectCode(t, learner.json("POST", mark, map[string]string{"locale": "vi"}), http.StatusBadGateway, "tutor.badFeedback")

	fake.answer = []string{photoMarks}
	marked := expect[speakingJSON](t, learner.json("POST", mark, map[string]string{"locale": "vi"}), http.StatusOK)
	if marked.Status != "marked" || marked.Score == nil || *marked.Score != 50 || marked.Feedback == nil ||
		marked.Feedback.Level != "A2" || marked.Transcript != heardOnPhoto {
		t.Fatalf("marked %+v", marked)
	}
	sent := fake.last(t)
	if !strings.Contains(sent[0].Content, "wicker baskets") || sent[1].Content != heardOnPhoto {
		t.Fatalf("the tutor was sent %+v", sent)
	}
	// Marked once: the tutor is not asked again.
	expectCode(t, learner.json("POST", mark, map[string]string{}), http.StatusConflict, "speaking.busy")

	if n := h.count(t, `select count(*) from mistakes where source = 'speaking' and kind = 'line'`); n != 1 {
		t.Fatalf("%d sentences in the review, want 1", n)
	}
	second := recordAnswer(t, learner, "coffee-1")
	h.hear(t, second.ID, "I go every day with my friend.", "")
	expect[speakingJSON](t, learner.json("POST", "/api/speaking/"+second.ID+"/mark", map[string]string{}), http.StatusOK)
	if n := h.count(t, `select count(*) from learning_events where kind = 'speaking'`); n != 1 {
		t.Fatalf("%d answers counted toward the goal, want the day's first only", n)
	}

	// Another learner reaches none of it.
	other := h.login("other@example.com")
	for _, call := range [][2]string{{"GET", ""}, {"GET", "/audio"}, {"DELETE", ""}} {
		expectStatus(t, other.do(call[0], "/api/speaking/"+answer.ID+call[1], "", nil), http.StatusNotFound)
	}
	expectStatus(t, other.json("POST", mark, map[string]string{}), http.StatusNotFound)

	url := expect[struct {
		URL string `json:"url"`
	}](t, learner.do("GET", "/api/speaking/"+answer.ID+"/audio", "", nil), http.StatusOK)
	if url.URL == "" {
		t.Fatal("no recording to play back")
	}
	export := expect[struct {
		SpokenAnswers []struct {
			Transcript string `json:"transcript"`
			Recording  string `json:"recording"`
		} `json:"spokenAnswers"`
	}](t, learner.do("GET", "/api/account/export", "", nil), http.StatusOK)
	if len(export.SpokenAnswers) != 2 || export.SpokenAnswers[0].Transcript != heardOnPhoto || export.SpokenAnswers[0].Recording == "" {
		t.Fatalf("exported %+v", export)
	}

	// The recordings go with the answer, and with the account.
	before := countObjects(t, h)
	expectStatus(t, learner.do("DELETE", "/api/speaking/"+answer.ID, "", nil), http.StatusNoContent)
	if got := countObjects(t, h); got != before-1 {
		t.Fatalf("%d objects after deleting an answer, had %d", got, before)
	}
	expectStatus(t, learner.json("DELETE", "/api/account", map[string]any{"email": "learner@example.com"}), http.StatusNoContent)
	if got := countObjects(t, h); got != before-2 {
		t.Fatalf("%d objects after deleting the account, had %d", got, before)
	}
}

func TestATextReadAloudIsMarkedWithoutTheTutor(t *testing.T) {
	h := newHarness(t)
	h.srv.Tutor = nil
	learner := h.login("learner@example.com")

	expectCode(t, learner.do("POST", "/api/speaking?task=photo-market", "audio/webm", bytes.NewReader(silentWAV(1))),
		http.StatusServiceUnavailable, "tutor.unavailable")
	expectCode(t, learner.do("POST", "/api/speaking?task=nope", "audio/webm", bytes.NewReader(silentWAV(1))),
		http.StatusBadRequest, "speaking.task")
	expectStatus(t, learner.do("POST", "/api/speaking?task=read-museum", "text/html", strings.NewReader("<p>")),
		http.StatusUnsupportedMediaType)

	answer := recordAnswer(t, learner, "read-museum")
	h.hear(t, answer.ID, "welcome to the museum", `{"accuracy": 0.876, "heard": [], "line": [], "missed": ["entrance"]}`)
	marked := expect[speakingJSON](t, learner.json("POST", "/api/speaking/"+answer.ID+"/mark", map[string]string{}), http.StatusOK)
	if marked.Score == nil || *marked.Score != 88 || marked.Feedback != nil {
		t.Fatalf("marked %+v", marked)
	}
	var item, example string
	if err := h.pool.QueryRow(context.Background(),
		`select item, detail->>'example' from mistakes where source = 'speaking' and kind = 'say'`).Scan(&item, &example); err != nil {
		t.Fatal(err)
	}
	if item != "entrance" || example != "Guided tours begin every hour at the main entrance." {
		t.Fatalf("in the review: %q, %q", item, example)
	}
}

package api_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
)

// Luyện viết: the learner writes to a task, the tutor marks it, and the
// writing is kept with its marks; the corrected sentences come back in Ôn lỗi
// sai.

type writingJSON struct {
	ID       string `json:"id"`
	Task     string `json:"task"`
	Kind     string `json:"kind"`
	Title    string `json:"title"`
	Prompt   string `json:"prompt"`
	Body     string `json:"body"`
	Words    int    `json:"words"`
	Score    int    `json:"score"`
	Feedback *struct {
		Level       string `json:"level"`
		Summary     string `json:"summary"`
		Corrections []struct {
			Corrected string `json:"corrected"`
		} `json:"corrections"`
		Improved string `json:"improved"`
	} `json:"feedback"`
}

const marks = `{"scores": {"task": 4, "grammar": 3, "vocabulary": 3, "organisation": 4}, "level": "B1",
	"summary": "Email rõ ràng, đủ ý.", "strengths": ["Chào hỏi lịch sự"],
	"corrections": [
		{"original": "I can comes on Friday.", "corrected": "I can come to the lunch on Friday.", "why": "Sau can dùng động từ nguyên mẫu.", "vi": "Tôi có thể đến bữa trưa vào thứ Sáu."},
		{"original": "Ok.", "corrected": "Okay.", "why": "Viết đầy đủ.", "vi": "Được."}
	],
	"improved": "Hi Minh, thank you for organising the lunch.", "tips": ["Dùng câu hỏi lịch sự"]}`

// lunchReply is a reply to the team-lunch email, long enough to be marked.
var lunchReply = "Hi Minh, thank you for the email. I can comes on Friday. I think a Vietnamese restaurant near the office is a good idea. " +
	"What time does the lunch start? Should we bring a small gift for the new colleagues? Ok. Best, Lan"

func TestAWritingIsMarkedKeptAndReviewed(t *testing.T) {
	h := newHarness(t)
	fake := withTutor(t, h, 0)
	learner := h.login("learner@example.com")

	listed := expect[struct {
		Tasks []struct {
			ID   string `json:"id"`
			Kind string `json:"kind"`
		} `json:"tasks"`
		Writings []writingJSON `json:"writings"`
	}](t, learner.do("GET", "/api/writing", "", nil), http.StatusOK)
	if len(listed.Tasks) < 6 || len(listed.Writings) != 0 {
		t.Fatalf("listed %+v", listed)
	}

	fake.answer = []string{marks[:40], marks[40:]}
	saved := expect[writingJSON](t, learner.json("POST", "/api/writing",
		map[string]string{"task": "email-team-lunch", "text": lunchReply, "locale": "vi"}), http.StatusCreated)
	if saved.Score != 70 || saved.Kind != "email" || saved.Title != "The team lunch" || saved.Words != 43 ||
		!strings.Contains(saved.Prompt, "Team lunch next Friday") || saved.Body != lunchReply ||
		saved.Feedback == nil || saved.Feedback.Level != "B1" || len(saved.Feedback.Corrections) != 2 {
		t.Fatalf("saved %+v", saved)
	}
	sent := fake.last(t)
	if !strings.Contains(sent[0].Content, "the tag vi") || sent[1].Content != lunchReply {
		t.Fatalf("the tutor was sent %+v", sent)
	}

	// The corrected sentence long enough to put back in order is in the review.
	var lines []string
	rows, err := h.pool.Query(context.Background(), `select item from mistakes where source = 'writing' and kind = 'line'`)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var item string
		if err := rows.Scan(&item); err != nil {
			t.Fatal(err)
		}
		lines = append(lines, item)
	}
	rows.Close()
	if len(lines) != 1 || lines[0] != "I can come to the lunch on Friday." {
		t.Fatalf("review lines %v", lines)
	}

	// The day's first writing counts toward the goal; the second does not.
	fake.answer = []string{marks}
	expect[writingJSON](t, learner.json("POST", "/api/writing",
		map[string]string{"task": "free", "topic": "My weekend", "text": lunchReply}), http.StatusCreated)
	var counted int
	if err := h.pool.QueryRow(context.Background(), `select count(*) from learning_events where kind = 'writing'`).Scan(&counted); err != nil {
		t.Fatal(err)
	}
	if counted != 1 {
		t.Fatalf("%d writings counted toward the goal, want 1", counted)
	}

	kept := expect[writingJSON](t, learner.do("GET", "/api/writing/"+saved.ID, "", nil), http.StatusOK)
	if kept.Feedback == nil || kept.Feedback.Summary != "Email rõ ràng, đủ ý." || kept.Body != lunchReply {
		t.Fatalf("kept %+v", kept)
	}
	history := expect[struct {
		Writings []writingJSON `json:"writings"`
	}](t, learner.do("GET", "/api/writing", "", nil), http.StatusOK)
	if len(history.Writings) != 2 || history.Writings[0].Title != "My weekend" {
		t.Fatalf("history %+v", history.Writings)
	}

	// Another learner sees none of it.
	other := h.login("other@example.com")
	expectStatus(t, other.do("GET", "/api/writing/"+saved.ID, "", nil), http.StatusNotFound)
	expectStatus(t, other.do("DELETE", "/api/writing/"+saved.ID, "", nil), http.StatusNotFound)

	expectStatus(t, learner.do("DELETE", "/api/writing/"+saved.ID, "", nil), http.StatusNoContent)
	expectStatus(t, learner.do("GET", "/api/writing/"+saved.ID, "", nil), http.StatusNotFound)
}

func TestAWritingIsCheckedBeforeTheTutorIsAsked(t *testing.T) {
	h := newHarness(t)
	fake := withTutor(t, h, 0)
	learner := h.login("learner@example.com")

	expectCode(t, learner.json("POST", "/api/writing", map[string]string{"task": "nope", "text": lunchReply}),
		http.StatusBadRequest, "writing.task")
	expectCode(t, learner.json("POST", "/api/writing", map[string]string{"task": "free", "text": lunchReply}),
		http.StatusBadRequest, "writing.topic")
	expectCode(t, learner.json("POST", "/api/writing", map[string]string{"task": "email-team-lunch", "text": "Hi Minh, I can come."}),
		http.StatusBadRequest, "writing.tooShort")
	expectCode(t, learner.json("POST", "/api/writing", map[string]string{"task": "email-team-lunch", "text": strings.Repeat("word ", 900)}),
		http.StatusBadRequest, "writing.tooLong")
	fake.mu.Lock()
	asked := len(fake.received)
	fake.mu.Unlock()
	if asked != 0 {
		t.Fatalf("the tutor was asked %d times", asked)
	}

	// Marks that are not a report keep nothing.
	fake.answer = []string{"Great email, well done!"}
	expectCode(t, learner.json("POST", "/api/writing", map[string]string{"task": "email-team-lunch", "text": lunchReply}),
		http.StatusBadGateway, "tutor.badFeedback")
	var kept int
	if err := h.pool.QueryRow(context.Background(), `select count(*) from writings`).Scan(&kept); err != nil {
		t.Fatal(err)
	}
	if kept != 0 {
		t.Fatalf("%d writings kept", kept)
	}

	h.srv.Tutor = nil
	expectCode(t, learner.json("POST", "/api/writing", map[string]string{"task": "email-team-lunch", "text": lunchReply}),
		http.StatusServiceUnavailable, "tutor.unavailable")
}

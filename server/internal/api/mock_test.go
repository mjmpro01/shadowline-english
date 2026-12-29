package api_test

import (
	"bytes"
	"context"
	"net/http"
	"strconv"
	"strings"
	"testing"
)

// Thi thử: a whole paper sat in one go and marked with one question to the
// tutor.

type mockJSON struct {
	ID      string            `json:"id"`
	Status  string            `json:"status"`
	Score   *int              `json:"score"`
	Texts   map[string]string `json:"texts"`
	Answers []struct {
		ID         string `json:"id"`
		Number     int    `json:"number"`
		Status     string `json:"status"`
		Transcript string `json:"transcript"`
	} `json:"answers"`
	Report *struct {
		Summary string `json:"summary"`
		Items   []struct {
			Number  int    `json:"number"`
			Score   int    `json:"score"`
			Max     int    `json:"max"`
			Missing string `json:"missing"`
			Comment string `json:"comment"`
		} `json:"items"`
	} `json:"report"`
	Test *struct {
		Items []map[string]any `json:"items"`
	} `json:"test"`
}

func startMock(t *testing.T, c *client, body map[string]any) mockJSON {
	t.Helper()
	return expect[mockJSON](t, c.json("POST", "/api/mocks", body), http.StatusCreated)
}

func sayInMock(c *client, id string, number int) *http.Response {
	return c.do("POST", "/api/mocks/"+id+"/answers?number="+strconv.Itoa(number), "audio/webm", bytes.NewReader(silentWAV(1)))
}

func TestASpeakingMockIsHeardAndMarkedTogether(t *testing.T) {
	h := newHarness(t)
	fake := withTutor(t, h, 0)
	learner := h.login("learner@example.com")

	raw := expect[map[string]any](t, learner.do("GET", "/api/mocks", "", nil), http.StatusOK)
	if len(raw["papers"].([]any)) != 6 || len(raw["mocks"].([]any)) != 0 {
		t.Fatalf("listed %+v", raw)
	}

	expectCode(t, learner.json("POST", "/api/mocks", map[string]any{"paper": "nope"}), http.StatusBadRequest, "mock.paper")
	mock := startMock(t, learner, map[string]any{"paper": "speaking-1"})
	if mock.Status != "open" || mock.Test == nil || len(mock.Test.Items) != 11 {
		t.Fatalf("started %+v", mock)
	}
	mark := "/api/mocks/" + mock.ID + "/mark"
	expectCode(t, learner.json("POST", mark, map[string]string{}), http.StatusBadRequest, "mock.empty")

	before := countObjects(t, h)
	for _, n := range []int{1, 2, 3, 4, 5} {
		expectStatus(t, sayInMock(learner, mock.ID, n), http.StatusNoContent)
	}
	// Sent again: the first is kept, and the second leaves nothing behind.
	expectStatus(t, sayInMock(learner, mock.ID, 5), http.StatusNoContent)
	expectStatus(t, sayInMock(learner, mock.ID, 12), http.StatusBadRequest)
	if got := countObjects(t, h); got != before+5 {
		t.Fatalf("%d recordings kept, want 5", got-before)
	}
	expectCode(t, learner.json("POST", mark, map[string]string{}), http.StatusConflict, "mock.busy")

	open := expect[mockJSON](t, learner.do("GET", "/api/mocks/"+mock.ID, "", nil), http.StatusOK)
	if len(open.Answers) != 5 || open.Answers[4].Number != 5 {
		t.Fatalf("answered %+v", open.Answers)
	}
	h.hear(t, open.Answers[0].ID, "welcome", `{"accuracy": 0.97, "missed": []}`)
	h.hear(t, open.Answers[1].ID, "attention", `{"accuracy": 0.6, "missed": ["departure"]}`)
	h.hear(t, open.Answers[2].ID, "A woman pay for the food.", "")
	for i, why := range map[int]string{3: "silent", 4: "error"} {
		if _, err := h.pool.Exec(context.Background(), `update speakings set status = 'failed', error = $2 where id = $1`, open.Answers[i].ID, why); err != nil {
			t.Fatal(err)
		}
	}

	// The answers belong to the test: not listed, marked or deleted alone.
	listed := expect[struct {
		Speakings []speakingJSON `json:"speakings"`
	}](t, learner.do("GET", "/api/speaking", "", nil), http.StatusOK)
	if len(listed.Speakings) != 0 {
		t.Fatalf("a test's answers are in the practice list: %+v", listed.Speakings)
	}
	alone := "/api/speaking/" + open.Answers[2].ID
	expectCode(t, learner.json("POST", alone+"/mark", map[string]string{}), http.StatusConflict, "speaking.busy")
	expectStatus(t, learner.do("DELETE", alone, "", nil), http.StatusNotFound)
	expectStatus(t, learner.do("GET", alone+"/audio", "", nil), http.StatusOK)

	fake.answer = []string{"Well done!"}
	expectCode(t, learner.json("POST", mark, map[string]string{}), http.StatusBadGateway, "tutor.badFeedback")
	fake.answer = []string{`{"answers": [{"number": 3, "score": 2, "comment": "Đúng ảnh.", "corrections":
		[{"original": "A woman pay for the food.", "corrected": "A woman is paying for the food.", "why": "V-ing", "vi": "Một phụ nữ đang trả tiền đồ ăn."}],
		"better": "A woman is paying at the checkout."}], "level": "A2", "summary": "Khá ổn.", "strengths": [], "tips": ["Nói dài hơn"]}`}
	marked := expect[mockJSON](t, learner.json("POST", mark, map[string]string{"locale": "vi"}), http.StatusOK)
	// 15×4/6 + 15×2/6 + 20×0/6 (question 5 is lost, 6 and 7 blank) of 100.
	if marked.Status != "marked" || marked.Score == nil || *marked.Score != 30 || marked.Report == nil || len(marked.Report.Items) != 11 {
		t.Fatalf("marked %+v, score %v", marked, *marked.Score)
	}
	items := marked.Report.Items
	if items[0].Score != 3 || items[1].Score != 1 || items[2].Score != 2 || items[2].Comment == "" ||
		items[3].Missing != "silent" || items[4].Missing != "failed" || items[10].Missing != "blank" {
		t.Fatalf("marks %+v", items)
	}
	if sent := fake.last(t)[1].Content; !strings.Contains(sent, "Question 3") || strings.Contains(sent, "Question 1 ") {
		t.Fatalf("the tutor was sent %s", sent)
	}
	expectCode(t, learner.json("POST", mark, map[string]string{}), http.StatusConflict, "mock.busy")
	expectCode(t, sayInMock(learner, mock.ID, 6), http.StatusConflict, "mock.busy")
	if n := h.count(t, `select count(*) from mistakes where source = 'speaking'`); n != 2 {
		t.Fatalf("%d mistakes in the review, want the word and the sentence", n)
	}
	if n := h.count(t, `select count(*) from learning_events where kind = 'mock'`); n != 1 {
		t.Fatalf("%d mock tests counted toward the goal", n)
	}

	other := h.login("other@example.com")
	expectStatus(t, other.do("GET", "/api/mocks/"+mock.ID, "", nil), http.StatusNotFound)
	expectStatus(t, other.json("POST", mark, map[string]string{}), http.StatusNotFound)
	expectStatus(t, sayInMock(other, mock.ID, 7), http.StatusNotFound)
	expectStatus(t, other.do("DELETE", "/api/mocks/"+mock.ID, "", nil), http.StatusNotFound)

	expectStatus(t, learner.do("DELETE", "/api/mocks/"+mock.ID, "", nil), http.StatusNoContent)
	if got := countObjects(t, h); got != before {
		t.Fatalf("%d recordings left behind", got-before)
	}
}

func TestAWritingMockIsKeptBeforeItIsMarked(t *testing.T) {
	h := newHarness(t)
	fake := withTutor(t, h, 0)
	learner := h.login("learner@example.com")

	expectCode(t, learner.json("POST", "/api/mocks", map[string]any{"paper": "writing-1", "texts": map[string]string{"1": "  "}}),
		http.StatusBadRequest, "mock.empty")
	expectStatus(t, learner.json("POST", "/api/mocks", map[string]any{"paper": "writing-1", "texts": map[string]string{"9": "Hi"}}),
		http.StatusBadRequest)
	expectCode(t, learner.json("POST", "/api/mocks", map[string]any{"paper": "writing-1", "texts": map[string]string{"8": strings.Repeat("a", 4001)}}),
		http.StatusBadRequest, "writing.tooLong")

	mock := startMock(t, learner, map[string]any{"paper": "writing-1", "texts": map[string]string{
		"1": "A woman is using a machine.", "2": "", "8": "I would rather work for a small company."}})
	if len(mock.Texts) != 2 {
		t.Fatalf("kept %+v", mock.Texts)
	}
	mark := "/api/mocks/" + mock.ID + "/mark"
	expectStatus(t, sayInMock(learner, mock.ID, 1), http.StatusBadRequest)

	fake.answer = []string{`{"answers": [{"number": 1, "score": 3}, {"number": 8, "score": 1}], "summary": "Quá ngắn."}`}
	marked := expect[mockJSON](t, learner.json("POST", mark, map[string]string{}), http.StatusOK)
	// 25×3/15 + 40×1/5 = 13 of 100: 26 of 200.
	if marked.Score == nil || *marked.Score != 30 || marked.Report.Items[1].Missing != "blank" || marked.Report.Items[7].Score != 1 {
		t.Fatalf("marked %+v", marked)
	}
	export := expect[struct {
		MockTests []mockJSON `json:"mockTests"`
	}](t, learner.do("GET", "/api/account/export", "", nil), http.StatusOK)
	if len(export.MockTests) != 1 || export.MockTests[0].Texts["8"] == "" {
		t.Fatalf("exported %+v", export)
	}

	h.srv.Tutor = nil
	expectCode(t, learner.json("POST", "/api/mocks", map[string]any{"paper": "speaking-1"}), http.StatusServiceUnavailable, "tutor.unavailable")
}

package api_test

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/shadowline/server/internal/questions"
)

// The questions learners ask, gathered for the blog to answer: pasted ones
// and gathered ones become ranked topics the console can pin or skip.

type topicJSON struct {
	ID        string   `json:"id"`
	Key       string   `json:"key"`
	Lang      string   `json:"lang"`
	Title     string   `json:"title"`
	State     string   `json:"state"`
	Questions int      `json:"questions"`
	Sources   []string `json:"sources"`
	Covered   bool     `json:"covered"`
	Samples   []struct {
		Source string `json:"source"`
		Text   string `json:"text"`
	} `json:"samples"`
}

type topicsJSON struct {
	Topics []topicJSON `json:"topics"`
	More   bool        `json:"more"`
}

type stubSource struct {
	name  string
	items []questions.Item
}

func (s stubSource) Name() string     { return s.name }
func (s stubSource) Configured() bool { return true }
func (s stubSource) Fetch(context.Context, time.Time) ([]questions.Item, error) {
	return s.items, nil
}

func TestPastedQuestionsBecomeTopicsTheConsoleCanSort(t *testing.T) {
	h := newHarness(t)
	admin := h.login("admin@example.com")
	learner := h.login("learner@example.com")

	expectStatus(t, learner.do("GET", "/api/admin/questions/topics", "", nil), http.StatusForbidden)
	expectStatus(t, learner.json("POST", "/api/admin/questions/manual", map[string]string{"text": "x"}), http.StatusForbidden)

	got := expect[map[string]int](t, admin.json("POST", "/api/admin/questions/manual", map[string]string{
		"lang": "", "text": "Phân biệt since và for\nsince và for khác nhau thế nào\ncách phát âm th\nxin tài liệu ielts\n",
	}), http.StatusOK)
	if got["added"] != 3 {
		t.Fatalf("added %d, want 3 (the request for files is not a question)", got["added"])
	}
	list := expect[topicsJSON](t, admin.do("GET", "/api/admin/questions/topics?lang=vi", "", nil), http.StatusOK)
	if len(list.Topics) != 2 || list.Topics[0].Key != "diff:for|since" || list.Topics[0].Questions != 2 || list.Topics[0].Lang != "vi" {
		t.Fatalf("topics: %+v", list.Topics)
	}
	since := list.Topics[0]

	// Pinned first; skipped out of the new list; a bad state refused.
	expect[topicJSON](t, admin.json("PATCH", "/api/admin/questions/topics/"+list.Topics[1].ID, map[string]string{"state": "pinned"}), http.StatusOK)
	list = expect[topicsJSON](t, admin.do("GET", "/api/admin/questions/topics?lang=vi", "", nil), http.StatusOK)
	if list.Topics[0].State != "pinned" {
		t.Errorf("pinned is not first: %+v", list.Topics)
	}
	expect[topicJSON](t, admin.json("PATCH", "/api/admin/questions/topics/"+since.ID, map[string]string{"state": "skipped"}), http.StatusOK)
	if l := expect[topicsJSON](t, admin.do("GET", "/api/admin/questions/topics?state=new", "", nil), http.StatusOK); len(l.Topics) != 0 {
		t.Errorf("new topics: %+v", l.Topics)
	}
	expectStatus(t, admin.json("PATCH", "/api/admin/questions/topics/"+since.ID, map[string]string{"state": "maybe"}), http.StatusBadRequest)
	expectStatus(t, admin.do("GET", "/api/admin/questions/topics?lang=fr", "", nil), http.StatusBadRequest)

	// A published article on it covers it.
	a := expect[articleJSON](t, admin.json("POST", "/api/admin/articles", anArticle(nil)), http.StatusCreated)
	expect[articleJSON](t, admin.do("POST", "/api/admin/articles/"+a.ID+"/publish", "", nil), http.StatusOK)
	list = expect[topicsJSON](t, admin.do("GET", "/api/admin/questions/topics?lang=vi&state=skipped", "", nil), http.StatusOK)
	if len(list.Topics) != 1 || !list.Topics[0].Covered {
		t.Errorf("the since/for topic is not covered: %+v", list.Topics)
	}
	// Used, with the article that answered it.
	used := expect[map[string]any](t, admin.json("PATCH", "/api/admin/questions/topics/"+since.ID,
		map[string]string{"state": "used", "articlePair": a.PairID}), http.StatusOK)
	if used["articlePair"] != a.PairID {
		t.Errorf("used: %+v", used)
	}
}

func TestGatheringFromTheConsole(t *testing.T) {
	h := newHarness(t)
	admin := h.login("admin@example.com")
	h.srv.QuestionSources = []questions.Source{
		stubSource{name: questions.Reddit, items: []questions.Item{
			{Source: questions.Reddit, ExternalID: "r1", Text: "Affect vs effect, which one?", Lang: "en", Score: 80, Comments: 12, URL: "https://www.reddit.com/r/x/r1"},
			{Source: questions.Reddit, ExternalID: "r2", Text: "Best app to learn English?", Lang: "en", Score: 500},
		}},
		stubSource{name: questions.StackExchange, items: []questions.Item{
			{Source: questions.StackExchange, ExternalID: "ell:1", Text: "Difference between affect and effect", Lang: "en", Score: 30, Views: 2000},
		}},
	}
	runs := expect[[]map[string]any](t, admin.do("POST", "/api/admin/questions/gather", "", nil), http.StatusOK)
	if len(runs) != 2 || runs[0]["added"].(float64) != 1 || runs[1]["added"].(float64) != 1 {
		t.Fatalf("runs: %+v", runs)
	}
	list := expect[topicsJSON](t, admin.do("GET", "/api/admin/questions/topics?lang=en", "", nil), http.StatusOK)
	if len(list.Topics) != 1 || list.Topics[0].Questions != 2 || len(list.Topics[0].Sources) != 2 {
		t.Fatalf("topics: %+v", list.Topics)
	}
	sources := expect[[]map[string]any](t, admin.do("GET", "/api/admin/questions/sources", "", nil), http.StatusOK)
	if len(sources) != 3 || sources[0]["lastRun"] == nil || sources[2]["source"] != "manual" {
		t.Fatalf("sources: %+v", sources)
	}
}

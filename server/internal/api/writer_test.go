package api_test

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/shadowline/server/internal/tutor"
	"github.com/shadowline/server/internal/writer"
)

// The writer agent, as the console sets it up and runs it.

// bookModel writes one passing article in each language and passes every
// review.
type bookModel struct{}

func (bookModel) Complete(_ context.Context, m []tutor.Message, _ int) (string, tutor.Usage, error) {
	system := m[0].Content
	if strings.HasPrefix(system, "You review") {
		return `{"pass": true, "issues": []}`, tutor.Usage{PromptTokens: 100, CompletionTokens: 10, Reported: true}, nil
	}
	lang, para := "vi", "Đây là một đoạn giải thích rõ ràng về cách dùng since và for cho người học tiếng Anh hằng ngày ở Việt Nam."
	if strings.HasPrefix(system, "You adapt") {
		lang, para = "en", "This paragraph explains clearly how since and for are used by people who learn English every day."
	}
	var b strings.Builder
	for i := 1; i <= 4; i++ {
		fmt.Fprintf(&b, "## Part %d\n\n%s\n\n`I have lived here since 2020.`\n\n", i, strings.Repeat(para+" ", 7))
	}
	a := map[string]any{
		"title": map[string]string{"vi": "Phân biệt since và for", "en": "Since vs for: when to use which"}[lang],
		"slug":  "", "description": strings.Repeat("A clear description ", 5), "keyword": "since for", "topic": "Grammar",
		"body_md": b.String(), "faq": []map[string]string{{"q": "One?", "a": "Yes."}, {"q": "Two?", "a": "No."}},
	}
	out, _ := json.Marshal(a)
	return string(out), tutor.Usage{PromptTokens: 1000, CompletionTokens: 3000, Reported: true}, nil
}

type writerStatusJSON struct {
	Configured bool `json:"configured"`
	Settings   struct {
		Enabled     bool  `json:"enabled"`
		PerWeek     int   `json:"perWeek"`
		PublishDays []int `json:"publishDays"`
		PublishHour int   `json:"publishHour"`
		AutoPublish bool  `json:"autoPublish"`
	} `json:"settings"`
	Runs []struct {
		Status      string  `json:"status"`
		Trigger     string  `json:"trigger"`
		TopicTitle  string  `json:"topicTitle"`
		ArticlePair *string `json:"articlePair"`
	} `json:"runs"`
	TokensToday       int     `json:"tokensToday"`
	DailyTokens       int     `json:"dailyTokens"`
	PublishedThisWeek int     `json:"publishedThisWeek"`
	NextSlot          *string `json:"nextSlot"`
}

func TestTheConsoleSetsUpTheWriterAndRunsItByHand(t *testing.T) {
	h := newHarness(t)
	admin := h.login("admin@example.com")
	learner := h.login("learner@example.com")
	expectStatus(t, learner.do("GET", "/api/admin/writer", "", nil), http.StatusForbidden)

	// No model: the console says so, and writing now is refused.
	status := expect[writerStatusJSON](t, admin.do("GET", "/api/admin/writer", "", nil), http.StatusOK)
	if status.Configured || status.Settings.Enabled || status.Settings.PerWeek != 2 || status.NextSlot == nil {
		t.Fatalf("status: %+v", status)
	}
	expectStatus(t, admin.do("POST", "/api/admin/writer/run", "", nil), http.StatusServiceUnavailable)

	// Settings are kept, and checked.
	expectStatus(t, admin.json("PUT", "/api/admin/writer/settings", map[string]any{
		"enabled": true, "perWeek": 5, "publishDays": []int{2}, "publishHour": 8, "autoPublish": true}), http.StatusBadRequest)
	expectStatus(t, admin.json("PUT", "/api/admin/writer/settings", map[string]any{
		"enabled": true, "perWeek": 2, "publishDays": []int{}, "publishHour": 8, "autoPublish": true}), http.StatusBadRequest)
	expect[map[string]any](t, admin.json("PUT", "/api/admin/writer/settings", map[string]any{
		"enabled": true, "perWeek": 3, "publishDays": []int{1, 3, 5}, "publishHour": 20, "autoPublish": false}), http.StatusOK)

	h.srv.Writer = &writer.Writer{Store: h.store, Model: bookModel{}, DailyTokens: 100000}
	if got := expect[map[string]bool](t, admin.do("POST", "/api/admin/writer/run", "", nil), http.StatusAccepted); !got["started"] {
		t.Fatalf("run: %+v", got)
	}
	// It writes on after the answer: wait for its run to finish.
	deadline := time.Now().Add(10 * time.Second)
	for {
		status = expect[writerStatusJSON](t, admin.do("GET", "/api/admin/writer", "", nil), http.StatusOK)
		if len(status.Runs) == 1 && status.Runs[0].Status != "running" {
			break
		}
		if time.Now().After(deadline) {
			t.Fatalf("still writing: %+v", status.Runs)
		}
		time.Sleep(50 * time.Millisecond)
	}
	// Auto-publish is off, so both languages wait as drafts.
	if r := status.Runs[0]; r.Status != "draft" || r.Trigger != "manual" || r.ArticlePair == nil || !status.Configured || status.TokensToday == 0 {
		t.Fatalf("after the run: %+v", status)
	}
	if !status.Settings.Enabled || status.Settings.PerWeek != 3 || status.Settings.PublishHour != 20 || status.Settings.AutoPublish {
		t.Errorf("settings: %+v", status.Settings)
	}
	all := expect[[]articleJSON](t, admin.do("GET", "/api/admin/articles", "", nil), http.StatusOK)
	if len(all) != 2 || all[0].Status != "draft" {
		t.Fatalf("articles: %+v", all)
	}
}

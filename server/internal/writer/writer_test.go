package writer

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/shadowline/server/internal/db"
	"github.com/shadowline/server/internal/questions"
	"github.com/shadowline/server/internal/store"
	"github.com/shadowline/server/internal/tutor"
)

// fakeArticle is an article that passes every rule.
func fakeArticle(lang, title string) Article {
	para := "Đây là một đoạn giải thích rõ ràng về cách dùng since và for trong tiếng Anh cho người học Việt Nam hằng ngày."
	if lang == "en" {
		para = "This paragraph explains clearly how since and for work in English for learners who practise every day."
	}
	var b strings.Builder
	for i := 1; i <= 4; i++ {
		fmt.Fprintf(&b, "## Section %d\n\n", i)
		for j := 0; j < 7; j++ {
			b.WriteString(para + " ")
		}
		b.WriteString("Example: `I have lived here since 2020.`\n\n")
	}
	a := Article{Title: title, Slug: "", Description: strings.Repeat("Mô tả bài viết ", 6), Keyword: "since và for", Topic: "Ngữ pháp", Body: b.String()}
	if lang == "en" {
		a.Description = strings.Repeat("What you will learn ", 5)
		a.Keyword, a.Topic = "since vs for", "Grammar"
	}
	a.FAQ = append(a.FAQ, struct {
		Q string `json:"q"`
		A string `json:"a"`
	}{"Q1?", "A1."}, struct {
		Q string `json:"q"`
		A string `json:"a"`
	}{"Q2?", "A2."})
	return a
}

// fakeModel answers as told: articles, then reviews.
type fakeModel struct {
	mu      sync.Mutex
	calls   []string
	review  func(n int) Verdict
	reviews int
	broken  bool
}

func (f *fakeModel) Complete(_ context.Context, m []tutor.Message, _ int) (string, tutor.Usage, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	system := m[0].Content
	usage := tutor.Usage{PromptTokens: 1000, CompletionTokens: 2000, Reported: true}
	switch {
	case strings.HasPrefix(system, "You review"):
		f.calls = append(f.calls, "review")
		f.reviews++
		v := Verdict{Pass: true}
		if f.review != nil {
			v = f.review(f.reviews)
		}
		b, _ := json.Marshal(v)
		return string(b), usage, nil
	case strings.HasPrefix(system, "You adapt"):
		f.calls = append(f.calls, "adapt")
		b, _ := json.Marshal(fakeArticle("en", "Since vs for: when to use which"))
		return string(b), usage, nil
	default:
		f.calls = append(f.calls, "write")
		if f.broken {
			return "Sorry, I cannot.", usage, nil
		}
		topic := strings.TrimPrefix(strings.SplitN(m[1].Content, "\n", 2)[0], "Topic: ")
		b, _ := json.Marshal(fakeArticle("vi", topic))
		return "```json\n" + string(b) + "\n```", usage, nil
	}
}

func testStore(t *testing.T) *store.Store {
	t.Helper()
	ctx := context.Background()
	adminURL := os.Getenv("TEST_DATABASE_URL")
	if adminURL == "" {
		t.Skip("set TEST_DATABASE_URL to write against Postgres")
	}
	name := fmt.Sprintf("shadowline_writer_%d", time.Now().UnixNano())
	admin, err := db.Open(ctx, adminURL)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := admin.Exec(ctx, "create database "+name); err != nil {
		t.Fatal(err)
	}
	admin.Close()
	u, _ := url.Parse(adminURL)
	u.Path = "/" + name
	pool, err := db.Open(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	if err := db.Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pool.Close()
		if a, err := db.Open(context.Background(), adminURL); err == nil {
			_, _ = a.Exec(context.Background(), "drop database if exists "+name)
			a.Close()
		}
	})
	return store.New(pool)
}

// Tuesday 2 December 2026, 09:00 in Hanoi.
var tuesday = time.Date(2026, 12, 1, 9, 0, 0, 0, Vietnam).AddDate(0, 0, 0)

func TestTheMostAskedTopicIsWrittenCheckedAndPublishedOnItsSlot(t *testing.T) {
	ctx := context.Background()
	st := testStore(t)
	if _, err := questions.AddManual(ctx, st, "vi", "Phân biệt since và for\nsince và for khác nhau thế nào?", tuesday); err != nil {
		t.Fatal(err)
	}
	model := &fakeModel{}
	clock := tuesday
	w := &Writer{Store: st, Model: model, Now: func() time.Time { return clock }}

	// Off by default.
	if ran, err := w.Due(ctx); err != nil || ran {
		t.Fatalf("ran while off: %v %v", ran, err)
	}
	settings, _ := st.WriterSettings(ctx)
	settings.Enabled = true
	settings.PublishDays = []int{2}
	settings.PublishHour = 10
	if _, err := st.SaveWriterSettings(ctx, settings); err != nil {
		t.Fatal(err)
	}
	if ran, _ := w.Due(ctx); ran {
		t.Fatal("ran before the hour")
	}
	clock = tuesday.Add(2 * time.Hour)
	ran, err := w.Due(ctx)
	if err != nil || !ran {
		t.Fatalf("did not run on its slot: %v", err)
	}
	if got := strings.Join(model.calls, ","); got != "write,review,adapt,review" {
		t.Errorf("calls: %s", got)
	}
	runs, _ := st.WriterRuns(ctx, 5)
	if len(runs) != 1 || runs[0].Status != "published" || runs[0].Slot == nil || runs[0].PromptTokens != 4000 || runs[0].TopicID == nil {
		t.Fatalf("run: %+v", runs)
	}
	all, _ := st.AllArticles(ctx)
	if len(all) != 2 || all[0].PairID != all[1].PairID || all[0].Status != "published" || all[0].Source != "agent" {
		t.Fatalf("articles: %+v", all)
	}
	topics, _, _ := st.ListTopics(ctx, "vi", "used", 5, 0)
	if len(topics) != 1 || topics[0].ArticlePair == nil {
		t.Errorf("the topic is not marked written: %+v", topics)
	}
	// The slot is written: not again the same day.
	if ran, _ := w.Due(ctx); ran {
		t.Error("ran twice in one slot")
	}
	// Next Tuesday, with nothing asked: a standing topic, and the week's count
	// starts again.
	clock = clock.AddDate(0, 0, 7)
	if ran, err := w.Due(ctx); err != nil || !ran {
		t.Fatalf("next week: %v", err)
	}
	runs, _ = st.WriterRuns(ctx, 5)
	if runs[0].TopicID != nil || runs[0].TopicTitle == Evergreen[0].Title {
		t.Errorf("the standing topic: %+v — since/for is answered already, so it is not the first", runs[0])
	}
}

func TestAnArticleThatFailsItsReviewTwiceIsKeptAsADraft(t *testing.T) {
	ctx := context.Background()
	st := testStore(t)
	model := &fakeModel{review: func(int) Verdict { return Verdict{Pass: false, Issues: []string{"an example is wrong"}} }}
	w := &Writer{Store: st, Model: model, Now: func() time.Time { return tuesday }}
	run, err := w.Run(ctx, nil, "manual")
	if err != nil {
		t.Fatal(err)
	}
	if run.Status != "draft" || len(run.Issues) != 2 || !strings.HasPrefix(run.Issues[0], "VI: ") {
		t.Fatalf("run: %+v", run)
	}
	if got := strings.Join(model.calls, ","); got != "write,review,write,review,adapt,review,adapt,review" {
		t.Errorf("calls: %s", got)
	}
	all, _ := st.AllArticles(ctx)
	if len(all) != 2 || all[0].Status != "draft" {
		t.Fatalf("articles: %+v", all)
	}
	// Written again on the same standing topic, the slugs do not clash.
	model.review = nil
	if run, err := w.Run(ctx, nil, "manual"); err != nil || run.Status != "draft" && run.Status != "published" {
		t.Fatalf("again: %+v %v", run, err)
	}
}

func TestGarbledAnswersFailTheRunAndTheCapStopsIt(t *testing.T) {
	ctx := context.Background()
	st := testStore(t)
	w := &Writer{Store: st, Model: &fakeModel{broken: true}, Now: func() time.Time { return tuesday }, DailyTokens: 5000}
	run, err := w.Run(ctx, nil, "manual")
	if err == nil || run.Status != "failed" || run.PromptTokens == 0 {
		t.Fatalf("a garbled answer: %+v %v", run, err)
	}
	w.Model = &fakeModel{}
	run, err = w.Run(ctx, nil, "manual")
	if err != nil || run.Status != "published" {
		t.Fatalf("within the cap: %+v %v", run, err)
	}
	run, err = w.Run(ctx, nil, "manual")
	if err != nil || run.Status != "skipped" || !strings.Contains(run.Error, "tokens") {
		t.Fatalf("over the cap: %+v %v", run, err)
	}
	if _, err := (&Writer{Store: st}).Run(ctx, nil, "manual"); err != ErrOff {
		t.Errorf("no model: %v", err)
	}
}

func TestTheScheduleFollowsVietnamsClock(t *testing.T) {
	s := store.WriterSettings{PublishDays: []int{2, 5}, PublishHour: 8}
	// Monday 23:30 UTC is Tuesday 06:30 in Hanoi: a day, but before the hour.
	if _, ok := SlotFor(s, time.Date(2026, 11, 30, 23, 30, 0, 0, time.UTC)); ok {
		t.Error("open before 08:00")
	}
	slot, ok := SlotFor(s, time.Date(2026, 12, 1, 1, 30, 0, 0, time.UTC))
	if !ok || slot.Format("2006-01-02") != "2026-12-01" {
		t.Errorf("Tuesday 08:30: %v %v", slot, ok)
	}
	if _, ok := SlotFor(s, time.Date(2026, 12, 2, 5, 0, 0, 0, Vietnam)); ok {
		t.Error("open on a Wednesday")
	}
	if ws := WeekStart(time.Date(2026, 12, 6, 23, 0, 0, 0, Vietnam)); ws.Format("2006-01-02") != "2026-11-30" {
		t.Errorf("week start %v", ws)
	}
	if next := NextSlot(s, time.Date(2026, 12, 1, 9, 0, 0, 0, Vietnam)); next.Format("2006-01-02 15") != "2026-12-04 08" {
		t.Errorf("next slot %v", next)
	}
}

func TestTheRulesAnArticleIsHeldTo(t *testing.T) {
	good := fakeArticle("vi", "Phân biệt since và for")
	if issues := Check(good, "vi", nil); len(issues) != 0 {
		t.Fatalf("a good article: %v", issues)
	}
	bad := good
	bad.Body += "\nBạn sẽ giỏi tiếng Anh trong 30 ngày với ELSA, dùng mã giảm giá ngay! [x](https://shop.example/a) [y](/blog/khong-co) <script>"
	issues := Check(bad, "vi", map[string]bool{"/blog/co": true})
	for _, want := range []string{"fluency", "another product", "discount", "not on the list", "not published", "raw HTML"} {
		if !strings.Contains(strings.Join(issues, "|"), want) {
			t.Errorf("not caught: %s in %v", want, issues)
		}
	}
	if issues := Check(good, "en", nil); !strings.Contains(strings.Join(issues, "|"), "partly written in Vietnamese") {
		t.Errorf("a Vietnamese body as the English one: %v", issues)
	}
	if v := ParseVerdict("not json"); v.Pass {
		t.Error("an unreadable review passed")
	}
	if _, err := ParseArticle("```json\n{\"title\":\"T\",\"body_md\":\"B\"}\n```"); err != nil {
		t.Error(err)
	}
}

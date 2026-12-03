package writer

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/shadowline/server/internal/blog"
	"github.com/shadowline/server/internal/questions"
	"github.com/shadowline/server/internal/store"
	"github.com/shadowline/server/internal/tutor"
)

// LLM is the model the writer asks: tutor.Client, or a stand-in in tests.
type LLM interface {
	Complete(ctx context.Context, messages []tutor.Message, budget int) (string, tutor.Usage, error)
}

// Writer writes the blog's articles.
type Writer struct {
	Store *store.Store
	// Model is nil when no model is set up; the writer then does nothing.
	Model LLM
	// DailyTokens caps what it may spend in a Vietnam day; 0 is no cap.
	DailyTokens int
	Log         *slog.Logger
	Now         func() time.Time
}

func (w *Writer) now() time.Time {
	if w.Now != nil {
		return w.Now()
	}
	return time.Now()
}

// ErrBusy is a run asked for while another is writing.
var ErrBusy = errors.New("the writer is writing already")

// ErrOff is a run asked for with no model set up.
var ErrOff = errors.New("the writer has no model: set TUTOR_API_KEY")

// Due runs the writer if a scheduled slot is open and unwritten: the agent is
// on, today is a publishing day and the hour has come, the week's articles are
// not all out, and today has not failed three times. It says whether it ran.
func (w *Writer) Due(ctx context.Context) (bool, error) {
	if w.Model == nil {
		return false, nil
	}
	settings, err := w.Store.WriterSettings(ctx)
	if err != nil || !settings.Enabled {
		return false, err
	}
	now := w.now()
	slot, open := SlotFor(settings, now)
	if !open {
		return false, nil
	}
	if done, err := w.Store.SlotWritten(ctx, slot); err != nil || done {
		return false, err
	}
	if fails, err := w.Store.SlotFailures(ctx, slot); err != nil || fails >= 3 {
		return false, err
	}
	if n, err := w.Store.AgentPublishedSince(ctx, WeekStart(now)); err != nil || n >= settings.PerWeek {
		return false, err
	}
	_, err = w.Run(ctx, &slot, "schedule")
	if errors.Is(err, ErrBusy) || errors.Is(err, store.ErrSlotTaken) {
		return false, nil
	}
	return true, err
}

// Run writes one article pair now, for a slot or by hand, and says how it
// went. It publishes only when both languages pass every check and the
// settings say to; otherwise it keeps them as drafts with what was wrong.
func (w *Writer) Run(ctx context.Context, slot *time.Time, trigger string) (store.WriterRun, error) {
	if w.Model == nil {
		return store.WriterRun{}, ErrOff
	}
	release, ok, err := w.Store.WriterLock(ctx)
	if err != nil {
		return store.WriterRun{}, err
	}
	if !ok {
		return store.WriterRun{}, ErrBusy
	}
	defer release()

	id, err := w.Store.StartWriterRun(ctx, slot, trigger, w.now())
	if err != nil {
		return store.WriterRun{}, err
	}
	run := store.WriterRun{ID: id, Trigger: trigger, Status: "failed"}
	err = w.write(ctx, &run)
	if err != nil {
		run.Status = "failed"
		run.Error = trim(err.Error(), 500)
	}
	// Recorded whatever happened: the tokens were spent either way.
	if ferr := w.Store.FinishWriterRun(context.WithoutCancel(ctx), run, w.now()); ferr != nil && err == nil {
		err = ferr
	}
	if w.Log != nil {
		w.Log.Info("writer run", "status", run.Status, "topic", run.TopicTitle, "issues", len(run.Issues), "error", run.Error)
	}
	return run, err
}

// write does a run's work, filling in run as it goes.
func (w *Writer) write(ctx context.Context, run *store.WriterRun) error {
	if w.DailyTokens > 0 {
		spent, err := w.Store.WriterTokensSince(ctx, DayStart(w.now()))
		if err != nil {
			return err
		}
		if spent >= w.DailyTokens {
			run.Status = "skipped"
			run.Error = fmt.Sprintf("today's allowance of %d tokens is spent", w.DailyTokens)
			return nil
		}
	}
	topic, asked, topicID, err := w.pick(ctx)
	if err != nil {
		return err
	}
	if topic == "" {
		run.Status = "skipped"
		run.Error = "nothing to write about: no question topic waiting, and every standing topic is written"
		return nil
	}
	run.TopicTitle, run.TopicID = topic, topicID

	viLinks, err := w.links(ctx, "vi")
	if err != nil {
		return err
	}
	enLinks, err := w.links(ctx, "en")
	if err != nil {
		return err
	}

	first := WriteMessages(topic, asked, keys(viLinks))
	vi, viIssues, err := w.draft(ctx, run, first, "vi", viLinks)
	if err != nil {
		return err
	}
	firstEn := AdaptMessages(vi, keys(enLinks))
	en, enIssues, err := w.draft(ctx, run, firstEn, "en", enLinks)
	if err != nil {
		return err
	}

	settings, err := w.Store.WriterSettings(ctx)
	if err != nil {
		return err
	}
	pair, err := w.save(ctx, vi, en)
	if err != nil {
		return err
	}
	run.ArticlePair = &pair
	for _, i := range viIssues {
		run.Issues = append(run.Issues, "VI: "+i)
	}
	for _, i := range enIssues {
		run.Issues = append(run.Issues, "EN: "+i)
	}
	run.Status = "draft"
	weekFull := false
	if run.Trigger == "manual" {
		n, err := w.Store.AgentPublishedSince(ctx, WeekStart(w.now()))
		if err != nil {
			return err
		}
		weekFull = n >= settings.PerWeek
	}
	if len(run.Issues) == 0 && settings.AutoPublish && !weekFull {
		if err := w.publish(ctx, pair); err != nil {
			return err
		}
		run.Status = "published"
	}
	if topicID != nil {
		if _, err := w.Store.SetTopicState(ctx, *topicID, "used", &pair); err != nil {
			return err
		}
	}
	return nil
}

// pick is what to write about: the best question topic the blog has not
// answered, else the first standing topic not yet written.
func (w *Writer) pick(ctx context.Context) (string, []string, *uuid.UUID, error) {
	headlines, err := w.Store.PublishedHeadlines(ctx)
	if err != nil {
		return "", nil, nil, err
	}
	candidates, err := w.Store.WriterTopics(ctx, 20, w.now())
	if err != nil {
		return "", nil, nil, err
	}
	for _, c := range candidates {
		if questions.Covered(c.Key, headlines) {
			continue
		}
		id := c.ID
		return c.Title, c.Samples, &id, nil
	}
	written, err := w.Store.WrittenTopicTitles(ctx)
	if err != nil {
		return "", nil, nil, err
	}
	done := map[string]bool{}
	for _, t := range written {
		done[t] = true
	}
	for _, e := range Evergreen {
		key, _ := questions.Signature(e.Title)
		if done[e.Title] || questions.Covered(key, headlines) {
			continue
		}
		return e.Title, e.Asked, nil, nil
	}
	return "", nil, nil, nil
}

// draft has the model write an article, checks it by rule and by a second
// read, and has it revised once if either finds something. It returns the
// article and what is still wrong with it.
func (w *Writer) draft(ctx context.Context, run *store.WriterRun, first []tutor.Message, lang string, links map[string]bool) (Article, []string, error) {
	answer, err := w.ask(ctx, run, first, ArticleBudget)
	if err != nil {
		return Article{}, nil, err
	}
	a, err := ParseArticle(answer)
	if err != nil {
		return Article{}, nil, err
	}
	issues, err := w.examine(ctx, run, a, lang, links)
	if err != nil || len(issues) == 0 {
		return a, issues, err
	}
	answer, err = w.ask(ctx, run, ReviseMessages(first, a, issues), ArticleBudget)
	if err != nil {
		return a, issues, err
	}
	revised, err := ParseArticle(answer)
	if err != nil {
		// The first version stands, with what was wrong with it.
		return a, issues, nil
	}
	issues, err = w.examine(ctx, run, revised, lang, links)
	return revised, issues, err
}

// examine is what is wrong with an article: by rule first, and only if the
// rules pass, by a second read.
func (w *Writer) examine(ctx context.Context, run *store.WriterRun, a Article, lang string, links map[string]bool) ([]string, error) {
	if issues := Check(a, lang, links); len(issues) > 0 {
		return issues, nil
	}
	answer, err := w.ask(ctx, run, ReviewMessages(a, lang), ReviewBudget)
	if err != nil {
		return nil, err
	}
	v := ParseVerdict(answer)
	if v.Pass {
		return nil, nil
	}
	return v.Issues, nil
}

// ask asks the model once, counting what it cost.
func (w *Writer) ask(ctx context.Context, run *store.WriterRun, messages []tutor.Message, budget int) (string, error) {
	answer, usage, err := w.Model.Complete(ctx, messages, budget)
	if usage.Reported {
		run.PromptTokens += usage.PromptTokens
		run.CompletionTokens += usage.CompletionTokens
	} else {
		// Not reported: roughly four characters a token, so the cap still holds.
		for _, m := range messages {
			run.PromptTokens += len(m.Content) / 4
		}
		run.CompletionTokens += len(answer) / 4
	}
	if err != nil {
		return "", fmt.Errorf("the model could not answer: %w", err)
	}
	return answer, nil
}

// links are a language's published articles, by path, for an article to link
// to and for its links to be checked against.
func (w *Writer) links(ctx context.Context, lang string) (map[string]bool, error) {
	list, err := w.Store.PublishedLinks(ctx, lang, 40)
	if err != nil {
		return nil, err
	}
	out := map[string]bool{}
	for _, a := range list {
		out[strings.TrimSuffix(blog.Path(a.Lang, a.Slug), "/")] = true
	}
	return out, nil
}

func keys(m map[string]bool) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	return out
}

// save keeps both languages as drafts of one article pair, finding a free slug
// when the model's is taken.
func (w *Writer) save(ctx context.Context, vi, en Article) (uuid.UUID, error) {
	first, err := w.create(ctx, vi, "vi", nil)
	if err != nil {
		return uuid.Nil, err
	}
	if _, err := w.create(ctx, en, "en", &first.PairID); err != nil {
		return uuid.Nil, err
	}
	return first.PairID, nil
}

func (w *Writer) create(ctx context.Context, a Article, lang string, pair *uuid.UUID) (store.Article, error) {
	in := store.ArticleInput{
		PairID: pair, Lang: lang, Title: trim(a.Title, store.ArticleTitleMax), Description: trim(a.Description, store.ArticleDescriptionMax),
		BodyMD: a.Body, Keyword: trim(a.Keyword, 120), Topic: trim(a.Topic, 40),
	}
	for _, f := range a.FAQ {
		if len(in.FAQ) < store.ArticleFAQMax {
			in.FAQ = append(in.FAQ, store.ArticleFAQ{Q: f.Q, A: f.A})
		}
	}
	base := store.ArticleSlug(a.Slug)
	if strings.TrimSpace(a.Slug) == "" {
		base = store.ArticleSlug(a.Title)
	}
	var bad store.ErrBadArticle
	for n := 1; n <= 20; n++ {
		in.Slug = base
		if n > 1 {
			in.Slug = fmt.Sprintf("%s-%d", base, n)
		}
		saved, err := w.Store.CreateArticle(ctx, in, "agent")
		if err == nil {
			return saved, nil
		}
		if !errors.As(err, &bad) || !strings.Contains(bad.Why, "slug") {
			return store.Article{}, err
		}
	}
	return store.Article{}, errors.New("no free slug for " + a.Title)
}

// publish puts both languages of a pair on the site.
func (w *Writer) publish(ctx context.Context, pair uuid.UUID) error {
	all, err := w.Store.AllArticles(ctx)
	if err != nil {
		return err
	}
	for _, a := range all {
		if a.PairID == pair {
			if _, err := w.Store.PublishArticle(ctx, a.ID, w.now()); err != nil {
				return err
			}
		}
	}
	return nil
}

func trim(s string, n int) string {
	s = strings.TrimSpace(s)
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return strings.TrimSpace(string(r[:n-1])) + "…"
}

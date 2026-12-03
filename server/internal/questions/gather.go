package questions

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/shadowline/server/internal/store"
)

// Every is how often questions are gathered from the sources.
const Every = 24 * time.Hour

// firstLook is how far back a source is read the first time.
const firstLook = 30 * 24 * time.Hour

// ErrBusy is a gather asked for while another runs.
var ErrBusy = errors.New("questions are being gathered already")

// ErrTooMany is more pasted questions than one paste takes.
var ErrTooMany = errors.New("at most 200 questions at a time")

// Gather reads every configured source, keeps the questions worth an article,
// and sorts them into topics. A source that fails is noted and the others run;
// one that is not configured is left out.
func Gather(ctx context.Context, st *store.Store, sources []Source, now time.Time) ([]store.QuestionRun, error) {
	release, ok, err := st.QuestionsLock(ctx)
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, ErrBusy
	}
	defer release()

	var runs []store.QuestionRun
	for _, src := range sources {
		if !src.Configured() {
			continue
		}
		since, err := st.LastGood(ctx, src.Name())
		if err != nil {
			return runs, err
		}
		if since.IsZero() {
			since = now.Add(-firstLook)
		}
		run := store.QuestionRun{Source: src.Name(), RanAt: now}
		items, ferr := src.Fetch(ctx, since)
		kept := keep(items)
		run.Fetched = len(items)
		if run.Added, err = st.UpsertQuestions(ctx, kept, now); err != nil {
			return runs, err
		}
		run.OK = ferr == nil
		if ferr != nil {
			run.Error = trim(ferr.Error(), 300)
		}
		if err := st.RecordQuestionRun(ctx, run); err != nil {
			return runs, err
		}
		runs = append(runs, run)
	}
	return runs, organize(ctx, st, now)
}

// listMark is how a pasted list numbers or bullets its lines.
var listMark = regexp.MustCompile(`^\s*(?:[-*•]|\d{1,3}[.)])\s+`)

// AddManual keeps questions an admin pasted, one per line, and sorts them in.
// It says how many were new.
func AddManual(ctx context.Context, st *store.Store, lang, text string, now time.Time) (int, error) {
	var items []Item
	for _, line := range strings.Split(text, "\n") {
		line = strings.TrimSpace(listMark.ReplaceAllString(line, ""))
		if line == "" {
			continue
		}
		l := lang
		if l != "vi" && l != "en" {
			l = LangOf(line)
		}
		items = append(items, Item{Source: Manual, ExternalID: fold(line), Text: trim(line, 300), Lang: l})
	}
	if len(items) > 200 {
		return 0, ErrTooMany
	}
	release, ok, err := st.QuestionsLock(ctx)
	if err != nil {
		return 0, err
	}
	if !ok {
		return 0, ErrBusy
	}
	defer release()
	kept := keep(items)
	added, err := st.UpsertQuestions(ctx, kept, now)
	if err != nil {
		return 0, err
	}
	if err := st.RecordQuestionRun(ctx, store.QuestionRun{Source: Manual, RanAt: now, OK: true, Fetched: len(items), Added: added}); err != nil {
		return added, err
	}
	return added, organize(ctx, st, now)
}

func keep(items []Item) []store.QuestionIn {
	var out []store.QuestionIn
	seen := map[string]bool{}
	for _, it := range items {
		if it.ExternalID == "" || seen[it.ExternalID] || !Worth(it) {
			continue
		}
		seen[it.ExternalID] = true
		out = append(out, store.QuestionIn{
			Source: it.Source, ExternalID: it.ExternalID, Text: it.Text, Lang: it.Lang, URL: it.URL,
			Score: it.Score, Comments: it.Comments, Views: it.Views, Impressions: it.Impressions,
			Clicks: it.Clicks, Position: it.Position,
		})
	}
	return out
}

// organize puts every new question in a topic, then scores every topic again.
func organize(ctx context.Context, st *store.Store, now time.Time) error {
	keys, err := st.TopicKeys(ctx)
	if err != nil {
		return err
	}
	byLang := map[string][]Candidate{}
	for _, k := range keys {
		byLang[k.Lang] = append(byLang[k.Lang], Candidate{ID: k.ID.String(), Key: k.Key, Words: WordsOf(k.Key)})
	}
	unsorted, err := st.UnsortedQuestions(ctx)
	if err != nil {
		return err
	}
	for _, q := range unsorted {
		key, words := Signature(q.Text)
		if key == "" {
			continue
		}
		var topic uuid.UUID
		if i := Match(key, words, byLang[q.Lang]); i >= 0 {
			topic = uuid.MustParse(byLang[q.Lang][i].ID)
		} else {
			if topic, err = st.EnsureTopic(ctx, q.Lang, key, q.Text); err != nil {
				return err
			}
			byLang[q.Lang] = append(byLang[q.Lang], Candidate{ID: topic.String(), Key: key, Words: words})
		}
		if err := st.AssignQuestion(ctx, q.ID, topic); err != nil {
			return err
		}
	}
	return rescore(ctx, st, now)
}

// rescore works out every topic's score, count and title from its questions.
func rescore(ctx context.Context, st *store.Store, now time.Time) error {
	qs, err := st.QuestionsToScore(ctx)
	if err != nil {
		return err
	}
	type tally struct {
		score, best float64
		n           int
		title       string
	}
	by := map[uuid.UUID]*tally{}
	for _, q := range qs {
		w := Weight(Item{Source: q.Source, Score: q.Score, Comments: q.Comments, Views: q.Views, Impressions: q.Impressions, Clicks: q.Clicks})
		t := by[q.TopicID]
		if t == nil {
			t = &tally{best: -1}
			by[q.TopicID] = t
		}
		t.score += Faded(w, q.LastSeen, now)
		t.n++
		// The title is the question that says it best: the most wanted one,
		// or, between equals, the one that reads as a question.
		if w > t.best || w == t.best && strings.HasSuffix(q.Text, "?") && !strings.HasSuffix(t.title, "?") {
			t.best, t.title = w, q.Text
		}
	}
	scores := make([]store.TopicScore, 0, len(by))
	for id, t := range by {
		// Asked again and again counts for something beyond each asking.
		bonus := 1 + 0.25*float64(t.n-1)
		scores = append(scores, store.TopicScore{ID: id, Score: t.score * bonus, Questions: t.n, Title: t.title})
	}
	return st.SetTopicScores(ctx, scores)
}

// Covered says whether a topic has been answered by a published article:
// enough of its words are in one's keyword and title.
func Covered(topicKey string, headlines []string) bool {
	words := WordsOf(topicKey)
	for _, h := range headlines {
		_, hw := Signature(h)
		if strings.HasPrefix(topicKey, "diff:") {
			if both(words, hw) {
				return true
			}
			continue
		}
		if Jaccard(words, hw) >= 0.6 {
			return true
		}
	}
	return false
}

func both(pair, words []string) bool {
	in := map[string]bool{}
	for _, w := range words {
		in[w] = true
	}
	for _, p := range pair {
		if !in[p] && !in[stem(p)] {
			return false
		}
	}
	return true
}

func trim(s string, n int) string {
	r := []rune(s)
	if len(r) <= n {
		return s
	}
	return string(r[:n]) + "…"
}

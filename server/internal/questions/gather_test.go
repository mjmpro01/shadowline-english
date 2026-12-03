package questions

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/shadowline/server/internal/db"
	"github.com/shadowline/server/internal/store"
)

func testStore(t *testing.T) *store.Store {
	t.Helper()
	ctx := context.Background()
	adminURL := os.Getenv("TEST_DATABASE_URL")
	if adminURL == "" {
		t.Skip("set TEST_DATABASE_URL to gather against Postgres")
	}
	name := fmt.Sprintf("shadowline_questions_%d", time.Now().UnixNano())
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

// fake is a source that gives what it is told to.
type fake struct {
	name  string
	on    bool
	items []Item
	err   error
	since []time.Time
}

func (f *fake) Name() string     { return f.name }
func (f *fake) Configured() bool { return f.on }
func (f *fake) Fetch(_ context.Context, since time.Time) ([]Item, error) {
	f.since = append(f.since, since)
	return f.items, f.err
}

func TestGatheringSortsQuestionsIntoRankedTopics(t *testing.T) {
	ctx := context.Background()
	st := testStore(t)
	now := time.Date(2026, 12, 1, 9, 0, 0, 0, time.UTC)
	reddit := &fake{name: Reddit, on: true, items: []Item{
		{Source: Reddit, ExternalID: "a", Text: "Since vs for — which one?", Lang: "en", Score: 120, Comments: 30},
		{Source: Reddit, ExternalID: "b", Text: "What is the difference between since and for?", Lang: "en", Score: 40, Comments: 8},
		{Source: Reddit, ExternalID: "c", Text: "Looking for a language exchange partner?", Lang: "en", Score: 999},
		{Source: Reddit, ExternalID: "d", Text: "How do I pronounce the th sound in think?", Lang: "en", Score: 5},
	}}
	broken := &fake{name: StackExchange, on: true, err: errors.New("HTTP 502")}
	off := &fake{name: SearchConsole}

	runs, err := Gather(ctx, st, []Source{reddit, broken, off}, now)
	if err != nil {
		t.Fatal(err)
	}
	if len(runs) != 2 || !runs[0].OK || runs[0].Fetched != 4 || runs[0].Added != 3 || runs[1].OK || runs[1].Error != "HTTP 502" {
		t.Fatalf("runs: %+v", runs)
	}
	if len(off.since) != 0 {
		t.Error("an unconfigured source was asked")
	}
	if want := now.Add(-firstLook); !reddit.since[0].Equal(want) {
		t.Errorf("first look from %v, want %v", reddit.since[0], want)
	}

	topics, _, err := st.ListTopics(ctx, "en", "", 10, 0)
	if err != nil {
		t.Fatal(err)
	}
	if len(topics) != 2 || topics[0].Key != "diff:for|since" || topics[0].Questions != 2 || topics[0].Title != "Since vs for — which one?" {
		t.Fatalf("topics: %+v", topics)
	}
	if topics[0].Score <= topics[1].Score || len(topics[0].Samples) != 2 || topics[0].Sources[0] != Reddit {
		t.Fatalf("ranking: %+v", topics)
	}

	// The next day: the same posts again, with more votes, and a pasted
	// Vietnamese question that asks the same thing in its own language.
	reddit.items[0].Score = 300
	next := now.Add(Every)
	runs, err = Gather(ctx, st, []Source{reddit}, next)
	if err != nil || runs[0].Added != 0 {
		t.Fatalf("again: %+v %v", runs, err)
	}
	if !reddit.since[1].Equal(now) {
		t.Errorf("read again from %v, want the last good run", reddit.since[1])
	}
	added, err := AddManual(ctx, st, "", "1. Phân biệt since và for\n- cách dùng since\n\n", next)
	if err != nil || added != 2 {
		t.Fatalf("pasted: %d %v", added, err)
	}
	vi, _, _ := st.ListTopics(ctx, "vi", "", 10, 0)
	if len(vi) != 2 {
		t.Fatalf("vietnamese topics: %+v", vi)
	}
	again, _, _ := st.ListTopics(ctx, "en", "", 10, 0)
	if again[0].Score <= topics[0].Score {
		t.Errorf("more votes, but the score went from %.2f to %.2f", topics[0].Score, again[0].Score)
	}

	// Pinned comes first; skipped can be filtered.
	if _, err := st.SetTopicState(ctx, again[1].ID, "pinned", nil); err != nil {
		t.Fatal(err)
	}
	pinned, _, _ := st.ListTopics(ctx, "en", "", 10, 0)
	if pinned[0].ID != again[1].ID {
		t.Error("a pinned topic is not first")
	}
	if got, _, _ := st.ListTopics(ctx, "en", "skipped", 10, 0); len(got) != 0 {
		t.Error("the skipped filter")
	}
}

func TestOneGatherAtATime(t *testing.T) {
	ctx := context.Background()
	st := testStore(t)
	release, ok, err := st.QuestionsLock(ctx)
	if err != nil || !ok {
		t.Fatal(ok, err)
	}
	if _, err := Gather(ctx, st, nil, time.Now()); !errors.Is(err, ErrBusy) {
		t.Fatalf("a second gather: %v", err)
	}
	release()
	if _, err := Gather(ctx, st, nil, time.Now()); err != nil {
		t.Fatal(err)
	}
}

func TestATopicTheBlogHasAnsweredIsCovered(t *testing.T) {
	if !Covered("diff:for|since", []string{"since và for Phân biệt since và for: dùng khi nào?"}) {
		t.Error("a comparison article")
	}
	key, _ := Signature("How do I pronounce the th sound in think?")
	if !Covered(key, []string{"th sound How to pronounce the TH sound in think and this"}) {
		t.Error("a pronunciation article")
	}
	if Covered(key, []string{"present perfect When to use the present perfect"}) {
		t.Error("an unrelated article")
	}
}

package db_test

import (
	"context"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/shadowline/server/internal/db"
)

func TestTheTOEICWordListHasFiftyWordsOfTheWordBankPerTopic(t *testing.T) {
	rows, err := db.ParseToeicWords(db.ToeicWordsFile())
	if err != nil {
		t.Fatal(err)
	}
	bank, err := db.ParseWordbank(db.WordbankFile())
	if err != nil {
		t.Fatal(err)
	}
	inBank := map[string]bool{}
	for _, r := range bank {
		inBank[strings.ToLower(r.Word)] = true
	}
	per := map[string]int{}
	for _, r := range rows {
		per[r.Topic]++
		if !inBank[r.Word] {
			t.Errorf("%s (%s) is not in the word bank", r.Word, r.Topic)
		}
	}
	if len(per) != len(db.ToeicTopics) {
		t.Errorf("%d topics, want %d", len(per), len(db.ToeicTopics))
	}
	for _, topic := range db.ToeicTopics {
		if per[topic] != db.ToeicWordsPerTopic {
			t.Errorf("%s has %d words, want %d", topic, per[topic], db.ToeicWordsPerTopic)
		}
	}

	for _, bad := range []string{
		"word\ttopic\nmemo\tgardening\n",
		"word\ttopic\nmemo\toffice\nmemo\tmeetings\n",
		"word\ttopic\nmemo\n",
	} {
		if _, err := db.ParseToeicWords(bad); err == nil {
			t.Errorf("accepted %q", bad)
		}
	}
}

func TestTheTOEICWordListIsLoadedOnceAndFollowsTheWordBank(t *testing.T) {
	adminURL := os.Getenv("TEST_DATABASE_URL")
	if adminURL == "" {
		t.Skip("set TEST_DATABASE_URL to run db tests against Postgres")
	}
	ctx := context.Background()
	name := "sl_tw_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	admin, err := pgxpool.New(ctx, adminURL)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = admin.Exec(context.Background(), "drop database if exists "+name+" with (force)")
		admin.Close()
	})
	if _, err := admin.Exec(ctx, "create database "+name); err != nil {
		t.Fatal(err)
	}
	pool, err := db.Open(ctx, replaceDatabase(adminURL, name))
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if err := db.Migrate(ctx, pool); err != nil {
		t.Fatalf("migrate: %v", err)
	}

	count := func(topic string) int {
		var n int
		if err := pool.QueryRow(ctx, `select count(*) from toeic_words where $1 = '' or topic = $1`, topic).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	if got := count(""); got != len(db.ToeicTopics)*db.ToeicWordsPerTopic {
		t.Fatalf("loaded %d words", got)
	}
	var first string
	if err := pool.QueryRow(ctx, `select word from toeic_words where topic = 'office' and position = 1`).Scan(&first); err != nil {
		t.Fatal(err)
	}
	rows, _ := db.ParseToeicWords(db.ToeicWordsFile())
	if first != rows[0].Word {
		t.Errorf("office starts with %q, the file with %q", first, rows[0].Word)
	}

	// The same files again change nothing.
	if loaded, err := db.SeedToeicWords(ctx, pool, db.ToeicWordsFile(), db.WordbankFile()); err != nil || loaded {
		t.Fatalf("loaded again: %v %v", loaded, err)
	}

	// A word that is not in the word bank is refused, and nothing changes.
	if _, err := db.SeedToeicWords(ctx, pool, "word\ttopic\nflibbertigibbet\toffice\n", db.WordbankFile()); err == nil {
		t.Fatal("a word outside the word bank was accepted")
	}
	if got := count(""); got != len(db.ToeicTopics)*db.ToeicWordsPerTopic {
		t.Fatalf("a refused list changed the table: %d words", got)
	}

	// A shorter list drops the rest.
	if _, err := db.SeedToeicWords(ctx, pool, "word\ttopic\nmemo\tmeetings\ninvoice\tfinance\n", db.WordbankFile()); err != nil {
		t.Fatal(err)
	}
	if count("") != 2 || count("meetings") != 1 {
		t.Fatalf("after a shorter list: %d words, %d in meetings", count(""), count("meetings"))
	}
}

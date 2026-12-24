package db_test

import (
	"context"
	"os"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/shadowline/server/internal/bank"
	"github.com/shadowline/server/internal/db"
	"github.com/shadowline/server/internal/store"
)

// A lesson's tags are the bank's: each one has at least three grammar and
// vocabulary questions at the stage's level, for the lesson to ask.
func TestThePathTagsAreInTheBank(t *testing.T) {
	f, err := db.ParsePath(db.PathContent())
	if err != nil {
		t.Fatal(err)
	}
	count := map[string]int{} // level/tag
	for _, raw := range db.BankContent() {
		bf, err := bank.Parse(raw)
		if err != nil {
			t.Fatal(err)
		}
		for _, it := range bf.Items {
			if it.Type == bank.TypeGV {
				count[bf.Level+"/"+it.Tag]++
			}
		}
	}
	tagged := 0
	for _, s := range f.Stages {
		level := store.BankLevel(s.Level)
		for _, l := range s.Lessons {
			if len(l.Tags) > 0 {
				tagged++
			}
			if level == "" && len(l.Tags) > 0 {
				t.Errorf("%s has tags, but the bank has nothing at %s", l.ID, s.Level)
			}
			for _, tag := range l.Tags {
				if n := count[level+"/"+tag]; n < 3 {
					t.Errorf("%s: the bank has %d %s questions on %q", l.ID, n, level, tag)
				}
			}
		}
	}
	if tagged < 40 {
		t.Errorf("only %d lessons have tags", tagged)
	}
}

// The path file is written by hand: these are its rules.
func TestThePathFileFollowsItsRules(t *testing.T) {
	f, err := db.ParsePath(db.PathContent())
	if err != nil {
		t.Fatal(err)
	}
	rows, err := db.ParseWordbank(db.WordbankFile())
	if err != nil {
		t.Fatal(err)
	}
	bank := map[string]bool{}
	for _, r := range rows {
		bank[strings.ToLower(r.Word)] = true
	}
	if f.Stages[0].ID != "zero" || f.Stages[len(f.Stages)-1].ID != "hero" {
		t.Fatalf("the path runs %s to %s", f.Stages[0].ID, f.Stages[len(f.Stages)-1].ID)
	}
	lessons := 0
	for _, s := range f.Stages {
		for _, l := range s.Lessons {
			lessons++
			if !strings.HasPrefix(l.ID, s.ID+"-") {
				t.Errorf("%s is in stage %s", l.ID, s.ID)
			}
			if n := len(l.Words); n < 6 || n > 8 {
				t.Errorf("%s teaches %d words", l.ID, n)
			}
			for _, w := range l.Words {
				switch {
				case w.Inline() && bank[strings.ToLower(w.Word)]:
					t.Errorf("%s gives %q in full, but the word bank has it", l.ID, w.Word)
				case !w.Inline() && !bank[strings.ToLower(w.Word)]:
					t.Errorf("%s: %q is not in the word bank", l.ID, w.Word)
				case w.Inline() && (w.Example == "" || w.ExampleVi == ""):
					t.Errorf("%s: %q has no example", l.ID, w.Word)
				}
			}
			for _, line := range l.Dialogue.Lines {
				if line.En == "" || line.Vi == "" || line.Speaker == "" {
					t.Errorf("%s: a line is missing a part: %+v", l.ID, line)
				}
			}
			if len(l.Dictation) != 3 {
				t.Errorf("%s dictates %d lines", l.ID, len(l.Dictation))
			}
		}
	}
	if lessons < 18 {
		t.Errorf("%d lessons", lessons)
	}
}

func TestThePathIsLoadedOncePerVersion(t *testing.T) {
	adminURL := os.Getenv("TEST_DATABASE_URL")
	if adminURL == "" {
		t.Skip("set TEST_DATABASE_URL to run db tests against Postgres")
	}
	ctx := context.Background()
	name := "sl_path_" + strings.ReplaceAll(uuid.NewString(), "-", "")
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
	f, _ := db.ParsePath(db.PathContent())
	want := 0
	for _, s := range f.Stages {
		want += len(s.Lessons)
	}
	var got, stages int
	if err := pool.QueryRow(ctx, `select (select count(*) from path_lessons), (select count(*) from path_stages)`).Scan(&got, &stages); err != nil {
		t.Fatal(err)
	}
	if got != want || stages != len(f.Stages) {
		t.Fatalf("loaded %d lessons in %d stages, the file has %d in %d", got, stages, want, len(f.Stages))
	}
	// The same file again: nothing to do.
	if loaded, err := db.SeedPath(ctx, pool, db.PathContent()); err != nil || loaded {
		t.Fatalf("reloaded the same file: %v %v", loaded, err)
	}
	// A file without the last lesson: it goes.
	smaller := strings.Replace(string(db.PathContent()), `"id": "a1-10"`, `"id": "a1-10-gone"`, 1)
	if loaded, err := db.SeedPath(ctx, pool, []byte(smaller)); err != nil || !loaded {
		t.Fatalf("a new version: %v %v", loaded, err)
	}
	var old, renamed int
	_ = pool.QueryRow(ctx, `select (select count(*) from path_lessons where id = 'a1-10'),
		(select count(*) from path_lessons where id = 'a1-10-gone')`).Scan(&old, &renamed)
	if old != 0 || renamed != 1 {
		t.Fatalf("after the edit: %d old, %d new", old, renamed)
	}
}

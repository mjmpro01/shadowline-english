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
)

func TestTheBankIsLoadedOncePerVersion(t *testing.T) {
	adminURL := os.Getenv("TEST_DATABASE_URL")
	if adminURL == "" {
		t.Skip("set TEST_DATABASE_URL to run db tests against Postgres")
	}
	ctx := context.Background()
	name := "sl_bank_" + strings.ReplaceAll(uuid.NewString(), "-", "")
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
	var items, tests, levels int
	if err := pool.QueryRow(ctx, `select (select count(*) from bank_items), (select count(*) from bank_tests),
		(select count(distinct level) from bank_items)`).Scan(&items, &tests, &levels); err != nil {
		t.Fatal(err)
	}
	if items < 600 || tests != 24+3 || levels != 5 { // four levels, the TOEIC minis and full tests
		t.Fatalf("loaded %d items, %d tests, %d levels", items, tests, levels)
	}
	if loaded, err := db.SeedBank(ctx, pool, db.BankContent()); err != nil || loaded {
		t.Fatalf("reloaded the same files: %v %v", loaded, err)
	}

	// An edit: a grammar item renamed goes, and its new self arrives. It is
	// one no test lists, so the file still holds together.
	files := db.BankContent()
	f, err := bank.Parse(files[3])
	if err != nil {
		t.Fatal(err)
	}
	used := map[string]bool{}
	for _, test := range f.Tests {
		for _, id := range test.GV {
			used[id] = true
		}
	}
	old := ""
	for _, it := range f.Items {
		if it.Type == bank.TypeGV && !used[it.ID] {
			old = it.ID
		}
	}
	files[3] = []byte(strings.Replace(string(files[3]), `"id": "`+old+`"`, `"id": "b2-gv-999"`, 1))
	if loaded, err := db.SeedBank(ctx, pool, files); err != nil || !loaded {
		t.Fatalf("a new version: %v %v", loaded, err)
	}
	var gone, arrived int
	_ = pool.QueryRow(ctx, `select (select count(*) from bank_items where id = $1),
		(select count(*) from bank_items where id = 'b2-gv-999')`, old).Scan(&gone, &arrived)
	if gone != 0 || arrived != 1 {
		t.Fatalf("after the edit: %s %d, new %d", old, gone, arrived)
	}

	// A broken file is refused, and nothing changes.
	broken := db.BankContent()
	broken[0] = []byte(strings.Replace(string(broken[0]), `"level": "A1"`, `"level": "Z9"`, 1))
	if _, err := db.SeedBank(ctx, pool, broken); err == nil {
		t.Fatal("a broken bank was loaded")
	}
}

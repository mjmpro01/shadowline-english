package db

import (
	"context"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/shadowline/server/internal/bank"
)

// The question bank, a file a level, written for Shadowline and kept in the
// repository for review. See docs/bank.md.
//
//go:embed data/bank/*.json
var bankFiles embed.FS

const bankMigration = "00065_bank"

// BankContent is the embedded bank, a file a level in level order, then the
// TOEIC practice.
func BankContent() [][]byte {
	out := make([][]byte, 0, len(bank.Files))
	for _, level := range bank.Files {
		raw, err := bankFiles.ReadFile("data/bank/" + strings.ToLower(level) + ".json")
		if err != nil {
			panic(err)
		}
		out = append(out, raw)
	}
	return out
}

func seedBank(ctx context.Context, pool *pgxpool.Pool) error {
	_, err := SeedBank(ctx, pool, BankContent())
	return err
}

// SeedBank makes the bank tables hold exactly the items and tests of the files,
// once per version of them (their hash is kept in schema_migrations). An item
// taken out of the files goes, with its audio; attempts keep the answers given.
func SeedBank(ctx context.Context, pool *pgxpool.Pool, files [][]byte) (bool, error) {
	h := sha256.New()
	parsed := make([]bank.File, 0, len(files))
	for _, raw := range files {
		h.Write(raw)
		f, err := bank.Parse(raw)
		if err != nil {
			return false, fmt.Errorf("the question bank: %w", err)
		}
		parsed = append(parsed, f)
	}
	marker := bankMigration + ":" + hex.EncodeToString(h.Sum(nil))[:8]

	tx, err := pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtext('bank'))`); err != nil {
		return false, err
	}
	tag, err := tx.Exec(ctx, `insert into schema_migrations (name) values ($1) on conflict do nothing`, marker)
	if err != nil {
		return false, err
	}
	if tag.RowsAffected() == 0 {
		return false, nil
	}

	var items, tests []string
	for _, f := range parsed {
		for i, it := range f.Items {
			content, err := json.Marshal(it)
			if err != nil {
				return false, err
			}
			items = append(items, it.ID)
			if _, err := tx.Exec(ctx, `
				insert into bank_items (id, level, type, skill, tag, content, position)
				values ($1, $2, $3, $4, $5, $6, $7)
				on conflict (id) do update set level = excluded.level, type = excluded.type,
				  skill = excluded.skill, tag = excluded.tag, content = excluded.content,
				  position = excluded.position`,
				it.ID, f.Level, it.Type, it.Skill, it.Tag, content, i+1); err != nil {
				return false, err
			}
		}
		for i, t := range f.Tests {
			sections, err := json.Marshal(t)
			if err != nil {
				return false, err
			}
			tests = append(tests, t.ID)
			if _, err := tx.Exec(ctx, `
				insert into bank_tests (id, level, position, title, minutes, sections)
				values ($1, $2, $3, $4, $5, $6)
				on conflict (id) do update set level = excluded.level, position = excluded.position,
				  title = excluded.title, minutes = excluded.minutes, sections = excluded.sections`,
				t.ID, f.Level, i+1, t.Title, t.Minutes, sections); err != nil {
				return false, err
			}
		}
	}
	if _, err := tx.Exec(ctx, `delete from bank_tests where not (id = any($1))`, tests); err != nil {
		return false, err
	}
	if _, err := tx.Exec(ctx, `delete from bank_items where not (id = any($1))`, items); err != nil {
		return false, err
	}
	return true, tx.Commit(ctx)
}

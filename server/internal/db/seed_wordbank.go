package db

import (
	"context"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The standard word bank, written for Shadowline and kept in the repository
// as a table anyone can review: see docs/wordbank.md.
//
//go:embed data/wordbank.tsv
var wordbankTSV string

const wordbankMigration = "00051_wordbank"

// WordbankColumns are the columns of data/wordbank.tsv, in order.
var WordbankColumns = []string{"word", "pos", "level", "topic", "meaning_vi", "example", "example_vi"}

// WordbankRow is one line of the word bank file.
type WordbankRow struct {
	Word, POS, Level, Topic, MeaningVi, Example, ExampleVi string
}

// ParseWordbank reads the word bank file: a header, then one tab-separated
// row per word. Blank lines and lines starting with # are skipped.
func ParseWordbank(raw string) ([]WordbankRow, error) {
	var rows []WordbankRow
	for i, line := range strings.Split(raw, "\n") {
		line = strings.TrimRight(line, "\r")
		if strings.TrimSpace(line) == "" || strings.HasPrefix(line, "#") {
			continue
		}
		f := strings.Split(line, "\t")
		if len(f) != len(WordbankColumns) {
			return nil, fmt.Errorf("wordbank line %d: %d columns, want %d", i+1, len(f), len(WordbankColumns))
		}
		// The header, not the word "word", which the bank also has.
		if f[0] == "word" && f[1] == "pos" {
			continue
		}
		for j := range f {
			f[j] = strings.TrimSpace(f[j])
		}
		rows = append(rows, WordbankRow{f[0], f[1], f[2], f[3], f[4], f[5], f[6]})
	}
	return rows, nil
}

// WordbankFile is the embedded word bank, for tests.
func WordbankFile() string { return wordbankTSV }

// seedWordbank keeps the wordbank table equal to the embedded file.
func seedWordbank(ctx context.Context, pool *pgxpool.Pool) error {
	_, err := SeedWordbank(ctx, pool, wordbankTSV)
	return err
}

// SeedWordbank makes the wordbank table hold exactly the rows of raw: new
// words are added, changed ones rewritten, and words no longer in it removed.
// It runs once per version of the file, recorded in schema_migrations under
// the file's hash, so starting the API again does nothing until the file is
// edited. It says whether it loaded anything.
func SeedWordbank(ctx context.Context, pool *pgxpool.Pool, raw string) (bool, error) {
	sum := sha256.Sum256([]byte(raw))
	// "v2": loaded again once, for the row the header check used to skip.
	marker := wordbankMigration + ":v2:" + hex.EncodeToString(sum[:])[:8]

	tx, err := pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	// One server at a time; the second finds the marker and leaves.
	if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtext('wordbank'))`); err != nil {
		return false, err
	}
	tag, err := tx.Exec(ctx, `insert into schema_migrations (name) values ($1) on conflict do nothing`, marker)
	if err != nil {
		return false, err
	}
	if tag.RowsAffected() == 0 {
		return false, nil
	}

	rows, err := ParseWordbank(raw)
	if err != nil {
		return false, err
	}
	if len(rows) == 0 {
		return false, fmt.Errorf("the word bank file has no rows")
	}
	if _, err := tx.Exec(ctx, `
		create temporary table wordbank_seed (
			ord int, word text, pos text, level text, topic text,
			meaning_vi text, example text, example_vi text
		) on commit drop`); err != nil {
		return false, err
	}
	src := make([][]any, len(rows))
	for i, r := range rows {
		src[i] = []any{i + 1, strings.ToLower(r.Word), r.POS, r.Level, r.Topic, r.MeaningVi, r.Example, r.ExampleVi}
	}
	if _, err := tx.CopyFrom(ctx, pgx.Identifier{"wordbank_seed"},
		[]string{"ord", "word", "pos", "level", "topic", "meaning_vi", "example", "example_vi"},
		pgx.CopyFromRows(src)); err != nil {
		return false, fmt.Errorf("copy wordbank: %w", err)
	}
	// A word's rank is its place in the frequency list; a word not in it
	// (a phrase, a British spelling) comes after all of those, in file order.
	if _, err := tx.Exec(ctx, `
		insert into wordbank (word, pos, level, topic, rank, meaning_vi, example, example_vi)
		select s.word, s.pos, s.level, s.topic, coalesce(r.rank, 20000 + s.ord),
		       s.meaning_vi, s.example, s.example_vi
		from wordbank_seed s left join word_ranks r on r.word = s.word
		on conflict (word) do update set
		  pos = excluded.pos, level = excluded.level, topic = excluded.topic, rank = excluded.rank,
		  meaning_vi = excluded.meaning_vi, example = excluded.example, example_vi = excluded.example_vi`); err != nil {
		return false, fmt.Errorf("upsert wordbank: %w", err)
	}
	if _, err := tx.Exec(ctx, `delete from wordbank w where not exists (select 1 from wordbank_seed s where s.word = w.word)`); err != nil {
		return false, err
	}
	// Earlier versions' markers go, so the table of migrations keeps one.
	if _, err := tx.Exec(ctx, `delete from schema_migrations where name like $1 and name <> $2`,
		wordbankMigration+":%", marker); err != nil {
		return false, err
	}
	return true, tx.Commit(ctx)
}

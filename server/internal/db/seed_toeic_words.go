package db

import (
	"context"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

// "Từ vựng TOEIC": 1,100 words of the word bank by business topic, chosen for
// Shadowline: see docs/wordbank.md.
//
//go:embed data/toeic_words.tsv
var toeicWordsTSV string

const toeicWordsMigration = "00069_toeic_words"

// ToeicTopics are the TOEIC word list's topics, in the order the app shows them.
var ToeicTopics = []string{"office", "meetings", "hiring", "finance", "marketing", "shopping",
	"shipping", "manufacturing", "travel", "dining", "property", "technology", "photos", "general"}

// MinToeicWordsPerTopic is the fewest words a topic has.
const MinToeicWordsPerTopic = 50

// ToeicWordRow is one line of the TOEIC word list.
type ToeicWordRow struct {
	Word, Topic string
}

// ParseToeicWords reads the TOEIC word list: a header, then a word and its
// topic per line, tab-separated. It refuses an unknown topic or a word listed
// twice.
func ParseToeicWords(raw string) ([]ToeicWordRow, error) {
	topics := map[string]bool{}
	for _, t := range ToeicTopics {
		topics[t] = true
	}
	seen := map[string]bool{}
	var rows []ToeicWordRow
	for i, line := range strings.Split(raw, "\n") {
		line = strings.TrimRight(line, "\r")
		if strings.TrimSpace(line) == "" || strings.HasPrefix(line, "#") {
			continue
		}
		f := strings.Split(line, "\t")
		if len(f) != 2 {
			return nil, fmt.Errorf("toeic words line %d: %d columns, want 2", i+1, len(f))
		}
		word, topic := strings.ToLower(strings.TrimSpace(f[0])), strings.TrimSpace(f[1])
		if word == "word" && topic == "topic" {
			continue
		}
		if !topics[topic] {
			return nil, fmt.Errorf("toeic words line %d: topic %q", i+1, topic)
		}
		if seen[word] {
			return nil, fmt.Errorf("toeic words line %d: %q listed twice", i+1, word)
		}
		seen[word] = true
		rows = append(rows, ToeicWordRow{word, topic})
	}
	return rows, nil
}

// ToeicWordsFile is the embedded list, for tests.
func ToeicWordsFile() string { return toeicWordsTSV }

func seedToeicWords(ctx context.Context, pool *pgxpool.Pool) error {
	_, err := SeedToeicWords(ctx, pool, toeicWordsTSV, wordbankTSV)
	return err
}

// SeedToeicWords makes toeic_words hold exactly the rows of raw. It runs once
// per version of the list and of the word bank (bank, the word bank file), so
// a word the word bank drops and adds back is listed again. A word that is not
// in the word bank is refused.
func SeedToeicWords(ctx context.Context, pool *pgxpool.Pool, raw, bank string) (bool, error) {
	sum := sha256.Sum256([]byte(raw + "\x00" + bank))
	marker := toeicWordsMigration + ":" + hex.EncodeToString(sum[:])[:8]

	tx, err := pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtext('toeic_words'))`); err != nil {
		return false, err
	}
	tag, err := tx.Exec(ctx, `insert into schema_migrations (name) values ($1) on conflict do nothing`, marker)
	if err != nil {
		return false, err
	}
	if tag.RowsAffected() == 0 {
		return false, nil
	}
	rows, err := ParseToeicWords(raw)
	if err != nil {
		return false, err
	}
	words := make([]string, len(rows))
	topics := make([]string, len(rows))
	for i, r := range rows {
		words[i], topics[i] = r.Word, r.Topic
	}
	var missing []string
	if err := tx.QueryRow(ctx, `
		select coalesce(array_agg(w), '{}') from unnest($1::text[]) w
		where not exists (select 1 from wordbank b where b.word = w)`, words).Scan(&missing); err != nil {
		return false, err
	}
	if len(missing) > 0 {
		return false, fmt.Errorf("toeic words not in the word bank: %s", strings.Join(missing, ", "))
	}
	if _, err := tx.Exec(ctx, `delete from toeic_words where word <> all($1)`, words); err != nil {
		return false, err
	}
	// A word's position counts within its topic, in file order.
	if _, err := tx.Exec(ctx, `
		insert into toeic_words (word, topic, position)
		select w, t, row_number() over (partition by t order by o)
		from unnest($1::text[], $2::text[]) with ordinality as s(w, t, o)
		on conflict (word) do update set topic = excluded.topic, position = excluded.position`,
		words, topics); err != nil {
		return false, fmt.Errorf("upsert toeic words: %w", err)
	}
	if _, err := tx.Exec(ctx, `delete from schema_migrations where name like $1 and name <> $2`,
		toeicWordsMigration+":%", marker); err != nil {
		return false, err
	}
	return true, tx.Commit(ctx)
}

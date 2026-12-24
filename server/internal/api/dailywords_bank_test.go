package api_test

import (
	"context"
	"net/http"
	"strings"
	"testing"
)

// The day's words ask one vocabulary question from the bank when one of them
// is its answer; a wrong one goes to the review with the day's finish.
func TestTheDaysWordsAskTheBankAboutOneOfThem(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	c := h.login("daily-bank@example.com")
	expect[map[string]any](t, c.json("PUT", "/api/daily-words/prefs", map[string]any{"perDay": 5, "level": "A1"}), http.StatusOK)

	type day struct {
		Day   string `json:"day"`
		Words []struct {
			Word string `json:"word"`
		} `json:"words"`
		Bank []pathBankJSON `json:"bank"`
	}
	first := expect[day](t, c.do("GET", "/api/daily-words", "", nil), http.StatusOK)
	if first.Bank == nil {
		t.Fatal("no bank list")
	}
	// Today's words get one the bank asks about.
	var word string
	if err := h.pool.QueryRow(ctx, `
		select w.word from bank_items b join wordbank w on w.word = lower(b.content->'options'->>((b.content->>'answer')::int))
		where b.type = 'gv' and b.skill = 'vocab' and b.level = 'A1' order by b.id limit 1`).Scan(&word); err != nil {
		t.Fatal(err)
	}
	if _, err := h.pool.Exec(ctx, `
		delete from daily_words where user_id = (select id from users where email = $1) and day = $2`, "daily-bank@example.com", first.Day); err != nil {
		t.Fatal(err)
	}
	if _, err := h.pool.Exec(ctx, `
		insert into daily_words (user_id, day, position, word) select id, $2, 1, $3 from users where email = $1`,
		"daily-bank@example.com", first.Day, word); err != nil {
		t.Fatal(err)
	}
	got := expect[day](t, c.do("GET", "/api/daily-words", "", nil), http.StatusOK)
	checkBank(t, "the day's words", got.Bank, 1, "A1")
	if !strings.EqualFold(got.Bank[0].Answer, word) {
		t.Fatalf("asked %+v about %q", got.Bank[0], word)
	}

	expectStatus(t, c.json("POST", "/api/daily-words/finish", map[string]any{
		"results": []map[string]any{{"word": word, "right": true}},
		"wrong":   []map[string]string{{"kind": "bank", "item": got.Bank[0].ID}, {"kind": "bank", "item": "nope"}},
	}), http.StatusOK)
	var n int
	if err := h.pool.QueryRow(ctx, `select count(*) from mistakes where kind = 'bank' and source = 'daily'`).Scan(&n); err != nil || n != 1 {
		t.Fatalf("%d kept (%v)", n, err)
	}
}

package db_test

import (
	"context"
	"os"
	"regexp"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/shadowline/server/internal/db"
)

// The word bank file is edited by hand, so these are its rules: what a row may
// hold, and that its example really uses the word.

var (
	wordbankPOS    = set("noun", "verb", "adj", "adv", "prep", "pron", "conj", "det", "num", "interj", "phrase")
	wordbankLevels = set("A1", "A2", "B1", "B2")
	wordbankTopics = set("people", "family", "body", "health", "food", "home", "clothes", "school", "work",
		"money", "shopping", "travel", "places", "nature", "time", "feelings", "communication", "everyday",
		"leisure", "technology", "general")
	// Vietnamese letters an English sentence never has.
	vietnamese = regexp.MustCompile(`[ăâđêôơưàáạảãầấậẩẫằắặẳẵèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]`)
	exampleTok = regexp.MustCompile(`[a-zé'’-]+`)
	// Forms the example may use that do not start like the word.
	irregular = map[string][]string{
		"be":   {"am", "is", "are", "was", "were", "been", "being", "i'm", "she's", "he's", "it's", "you're", "we're", "they're"},
		"foot": {"feet"}, "tooth": {"teeth"}, "win": {"won"}, "steal": {"stole"},
		"break": {"broke"}, "spin": {"spun"}, "come": {"came"}, "have": {"had", "has"},
		"grow": {"grew", "grown"}, "make": {"made"},
	}
)

func set(items ...string) map[string]bool {
	m := map[string]bool{}
	for _, it := range items {
		m[it] = true
	}
	return m
}

// usesWord says whether an example has the word, or a form of it: a token
// beginning with the word less its last letters ("study" in "studied", "make"
// in "making"), or a listed irregular form. A phrase is judged by its first
// word, then must have the rest in it.
func usesWord(word, example string) bool {
	ex := strings.ToLower(example)
	toks := exampleTok.FindAllString(ex, -1)
	w := strings.ToLower(word)
	rest := ""
	if i := strings.IndexByte(w, ' '); i > 0 {
		w, rest = w[:i], w[i+1:]
	}
	stem := w
	if len(w) > 3 && !strings.ContainsAny(w, "-'") {
		stem = w[:max(3, len(w)-2)]
	}
	found := false
	// "once-in-a-lifetime" holds "lifetime", "well-educated" "educated".
	for _, t := range toks {
		if strings.Contains(t, "-") && !strings.Contains(w, "-") {
			toks = append(toks, strings.Split(t, "-")...)
		}
	}
	for _, t := range toks {
		t = strings.ReplaceAll(t, "’", "'")
		if strings.HasPrefix(t, stem) {
			found = true
		}
		for _, f := range irregular[w] {
			if t == f {
				found = true
			}
		}
	}
	if !found {
		return false
	}
	for _, p := range strings.Fields(rest) {
		if !strings.Contains(ex, p) {
			return false
		}
	}
	return true
}

func TestTheWordBankFileFollowsItsRules(t *testing.T) {
	rows, err := db.ParseWordbank(db.WordbankFile())
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) < 2800 {
		t.Fatalf("%d words, want at least 2800", len(rows))
	}
	seen := map[string]bool{}
	levels := map[string]int{}
	for _, r := range rows {
		key := strings.ToLower(r.Word)
		if seen[key] {
			t.Errorf("%s: listed twice", r.Word)
		}
		seen[key] = true
		levels[r.Level]++
		switch {
		case r.Word == "" || r.MeaningVi == "" || r.Example == "" || r.ExampleVi == "":
			t.Errorf("%s: an empty field", r.Word)
		case !wordbankPOS[r.POS]:
			t.Errorf("%s: part of speech %q", r.Word, r.POS)
		case !wordbankLevels[r.Level]:
			t.Errorf("%s: level %q", r.Word, r.Level)
		case !wordbankTopics[r.Topic]:
			t.Errorf("%s: topic %q", r.Word, r.Topic)
		case !usesWord(r.Word, r.Example):
			t.Errorf("%s: the example does not use the word: %s", r.Word, r.Example)
		case !strings.ContainsAny(r.Example[len(r.Example)-1:], ".!?"):
			t.Errorf("%s: the example has no end mark: %s", r.Word, r.Example)
		// "café" and "résumé" are English too.
		case vietnamese.MatchString(strings.NewReplacer("café", "cafe", "résumé", "resume").Replace(strings.ToLower(r.Example))):
			t.Errorf("%s: the example is not English: %s", r.Word, r.Example)
		case !vietnamese.MatchString(strings.ToLower(r.ExampleVi)):
			t.Errorf("%s: the translation has no Vietnamese in it: %s", r.Word, r.ExampleVi)
		}
		if n := len(strings.Fields(r.Example)); n < 4 || n > 16 {
			t.Errorf("%s: the example has %d words", r.Word, n)
		}
	}
	for l := range wordbankLevels {
		if levels[l] < 400 {
			t.Errorf("level %s has %d words, want at least 400", l, levels[l])
		}
	}
}

func TestTheWordBankIsLoadedAndFollowsItsFile(t *testing.T) {
	adminURL := os.Getenv("TEST_DATABASE_URL")
	if adminURL == "" {
		t.Skip("set TEST_DATABASE_URL to run db tests against Postgres")
	}
	ctx := context.Background()
	name := "sl_wb_" + strings.ReplaceAll(uuid.NewString(), "-", "")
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

	rows, _ := db.ParseWordbank(db.WordbankFile())
	count := func() int {
		var n int
		if err := pool.QueryRow(ctx, `select count(*) from wordbank`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	if got := count(); got != len(rows) {
		t.Fatalf("loaded %d words, the file has %d", got, len(rows))
	}
	// Ranks come from the frequency list: "time" is common, "borrow" less so.
	var timeRank, borrowRank int
	if err := pool.QueryRow(ctx, `select (select rank from wordbank where word = 'time'),
		(select rank from wordbank where word = 'borrow')`).Scan(&timeRank, &borrowRank); err != nil {
		t.Fatal(err)
	}
	if timeRank <= 0 || timeRank >= borrowRank {
		t.Errorf("ranks: time %d, borrow %d", timeRank, borrowRank)
	}

	// The same file again changes nothing.
	if loaded, err := db.SeedWordbank(ctx, pool, db.WordbankFile()); err != nil || loaded {
		t.Fatalf("the same file was loaded again: %v %v", loaded, err)
	}
	if err := db.Migrate(ctx, pool); err != nil {
		t.Fatalf("migrate again: %v", err)
	}

	// An edited file is loaded: a word changed, a word gone, a word new.
	edited := strings.Join(db.WordbankColumns, "\t") + "\n" +
		"time\tnoun\tA2\ttime\tthời gian\tWhat time is it now?\tBây giờ là mấy giờ?\n" +
		"zebra crossing\tphrase\tA2\ttravel\tvạch qua đường\tCross at the zebra crossing.\tQua đường ở vạch kẻ nhé.\n"
	loaded, err := db.SeedWordbank(ctx, pool, edited)
	if err != nil || !loaded {
		t.Fatalf("an edited file was not loaded: %v %v", loaded, err)
	}
	if got := count(); got != 2 {
		t.Fatalf("after the edit there are %d words, want 2", got)
	}
	var level, example string
	var rank int
	if err := pool.QueryRow(ctx, `select level, example from wordbank where word = 'time'`).Scan(&level, &example); err != nil {
		t.Fatal(err)
	}
	if level != "A2" || example != "What time is it now?" {
		t.Errorf("time was not rewritten: %s %s", level, example)
	}
	if err := pool.QueryRow(ctx, `select rank from wordbank where word = 'zebra crossing'`).Scan(&rank); err != nil {
		t.Fatal(err)
	}
	if rank < 20000 {
		t.Errorf("a phrase outside the frequency list ranks %d", rank)
	}
	var markers int
	if err := pool.QueryRow(ctx, `select count(*) from schema_migrations where name like '00051_wordbank:%'`).Scan(&markers); err != nil {
		t.Fatal(err)
	}
	if markers != 1 {
		t.Errorf("%d word bank markers, want 1", markers)
	}
}

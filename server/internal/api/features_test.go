package api_test

import (
	"context"
	"net/http"
	"os"
	"regexp"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/shadowline/server/internal/store"
)

func featureNow(t *testing.T, admin *client, days string) (store.FeatureReport, map[string]store.FeatureUse) {
	t.Helper()
	report := expect[store.FeatureReport](t, admin.json("GET", "/api/admin/features?days="+days, nil), http.StatusOK)
	byKey := map[string]store.FeatureUse{}
	for _, f := range report.Features {
		byKey[f.Key] = f
	}
	if len(report.Features) != len(store.Features) {
		t.Fatalf("%d features listed of %d", len(report.Features), len(store.Features))
	}
	return report, byKey
}

func (h *harness) featureDay(t *testing.T, user uuid.UUID, feature string, ago, opens, uses int) {
	t.Helper()
	if _, err := h.pool.Exec(context.Background(), `
		insert into feature_days (user_id, feature, day, opens, uses)
		values ($1, $2, (now() at time zone 'Asia/Ho_Chi_Minh')::date - $3::int, $4, $5)`,
		user, feature, ago, opens, uses); err != nil {
		t.Fatal(err)
	}
}

func TestTheConsoleSeesWhatIsOpenedAndUsed(t *testing.T) {
	h := newHarness(t)
	admin := h.login("admin@example.com")
	learner := h.login("learner@example.com")
	other := h.login("other@example.com")
	expectStatus(t, learner.json("GET", "/api/admin/features", nil), http.StatusForbidden)
	expectStatus(t, admin.json("GET", "/api/admin/features?days=3", nil), http.StatusBadRequest)

	report, _ := featureNow(t, admin, "30")
	if report.Since != "" {
		t.Fatalf("opens counted from %q before there were any", report.Since)
	}

	opened := func(c *client, feature string, want int) {
		t.Helper()
		expectStatus(t, c.json("POST", "/api/opened", map[string]any{"feature": feature}), want)
	}
	opened(learner, "phrasebook", http.StatusNoContent)
	opened(learner, "phrasebook", http.StatusNoContent)
	opened(other, "phrasebook", http.StatusNoContent)
	opened(learner, "guide", http.StatusNoContent)
	opened(learner, "writing", http.StatusNoContent)
	// An admin opens everything, and is not counted.
	opened(admin, "dub", http.StatusNoContent)
	// No such feature, and one without a screen to open.
	opened(learner, "nonsense", http.StatusBadRequest)
	opened(learner, "tutor", http.StatusBadRequest)

	// One phrase kept, and one refused: only the first is a use.
	phrase := map[string]any{"phrase": "It's on me", "situation": "Paying"}
	if res := learner.json("POST", "/api/phrasebook", phrase); res.StatusCode >= 300 {
		t.Fatalf("add a phrase: %d", res.StatusCode)
	}
	if res := other.json("POST", "/api/phrasebook", map[string]any{"phrase": ""}); res.StatusCode < 400 {
		t.Fatalf("an empty phrase was kept: %d", res.StatusCode)
	}

	report, by := featureNow(t, admin, "30")
	if report.Since != report.Today || report.Active != 2 {
		t.Fatalf("since %q, %d active", report.Since, report.Active)
	}
	if f := by["phrasebook"]; *f.Opened != 2 || f.Users != 1 || f.Uses != 1 || f.Returned != 0 || f.LastDay != report.Today {
		t.Fatalf("phrasebook: %+v, opened %d", f, *f.Opened)
	}
	// Opening a page only to look at is using it.
	if f := by["guide"]; *f.Opened != 1 || f.Users != 1 || f.Uses != 1 || f.Before != nil {
		t.Fatalf("guide: %+v", f)
	}
	if f := by["writing"]; *f.Opened != 1 || f.Users != 0 || f.LastDay != "" {
		t.Fatalf("writing: %+v", f)
	}
	if f := by["dub"]; *f.Opened != 0 || f.Users != 0 {
		t.Fatalf("the admin was counted: %+v", f)
	}
	if by["tutor"].Opened != nil {
		t.Fatal("the tutor has no screen to open")
	}

	// It is the learner's to take away with them.
	export := expect[struct {
		FeatureUse []store.FeatureDay `json:"featureUse"`
	}](t, learner.json("GET", "/api/account/export", nil), http.StatusOK)
	if len(export.FeatureUse) != 3 {
		t.Fatalf("exported: %+v", export.FeatureUse)
	}
}

func TestAFeatureIsComparedWithThePeriodBefore(t *testing.T) {
	h := newHarness(t)
	admin := h.login("admin@example.com")
	h.login("learner@example.com")
	h.login("other@example.com")
	learner, other := h.userID(t, "learner@example.com"), h.userID(t, "other@example.com")

	// In the last seven days, days 0 to 6; the seven before are 7 to 13.
	h.featureDay(t, learner, "dictation", 0, 1, 2)
	h.featureDay(t, learner, "dictation", 6, 0, 1)
	h.featureDay(t, learner, "dictation", 7, 0, 5)
	h.featureDay(t, other, "dictation", 13, 0, 1)
	h.featureDay(t, other, "writing", 14, 0, 1)

	_, by := featureNow(t, admin, "7")
	f := by["dictation"]
	if f.Users != 1 || f.Uses != 3 || f.Returned != 1 || f.Before == nil || *f.Before != 2 {
		t.Fatalf("dictation: %+v", f)
	}
	if f := by["writing"]; f.Users != 0 || *f.Before != 0 || f.LastDay == "" {
		t.Fatalf("writing: %+v", f)
	}
	if by["guide"].Before != nil || by["lookup"].Before != nil {
		t.Fatal("compared with days nobody was counting")
	}

	// Once opens have been counted for both periods, they compare as well.
	h.featureDay(t, other, "guide", 13, 1, 0)
	_, by = featureNow(t, admin, "7")
	if f := by["guide"]; f.Before == nil || *f.Before != 1 || f.Users != 0 {
		t.Fatalf("guide: %+v", f)
	}
}

// What was done before counting began is brought in by the migration, under
// keys the list has.
func TestThePastIsBroughtIn(t *testing.T) {
	h := newHarness(t)
	h.login("learner@example.com")
	learner := h.userID(t, "learner@example.com")
	ctx := context.Background()

	file, err := os.ReadFile("../db/migrations/00086_feature_days.sql")
	if err != nil {
		t.Fatal(err)
	}
	sql := string(file)
	backfill := sql[strings.Index(sql, "insert into feature_days"):strings.Index(sql, "-- +goose Down")]

	for _, q := range []string{
		`insert into learning_events (user_id, kind, points, at, day) values
			($1, 'take', 2, now(), '2026-01-05'), ($1, 'take', 2, now(), '2026-01-05'),
			($1, 'path_lesson', 10, now(), '2026-01-06'), ($1, 'game', 5, now(), '2026-01-06')`,
		// Ten at night UTC is the next day in Vietnam.
		`insert into game_plays (user_id, play_key, game, level, score, right_n, wrong_n, streak, at)
			values ($1, gen_random_uuid(), 'ear', 'A1', 10, 5, 0, 5, '2026-01-07T22:00:00Z')`,
		`insert into phrasebook (user_id, phrase, created_at) values ($1, 'Hi', '2026-01-08T03:00:00Z')`,
	} {
		if _, err := h.pool.Exec(ctx, q, learner); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := h.pool.Exec(ctx, backfill); err != nil {
		t.Fatal(err)
	}
	days, err := h.store.FeatureDaysOf(ctx, learner)
	if err != nil {
		t.Fatal(err)
	}
	want := []store.FeatureDay{
		{Day: "2026-01-05", Feature: "shadowing", Uses: 2},
		{Day: "2026-01-06", Feature: "path", Uses: 1},
		{Day: "2026-01-08", Feature: "game_ear", Uses: 1},
		{Day: "2026-01-08", Feature: "phrasebook", Uses: 1},
	}
	if len(days) != len(want) {
		t.Fatalf("brought in: %+v", days)
	}
	for i := range want {
		if days[i] != want[i] {
			t.Fatalf("brought in %+v, want %+v", days[i], want[i])
		}
	}

	keys := regexp.MustCompile(`(?:then|date,|day,) '(\w+)'`).FindAllStringSubmatch(backfill, -1)
	if len(keys) < 25 {
		t.Fatalf("only %d keys found in the migration", len(keys))
	}
	for _, k := range keys {
		if key := k[1]; key != "game_" && key != "arena_" && !store.KnownFeature(key) {
			t.Errorf("the migration writes %q, which is no feature", key)
		}
	}
	for game := range store.Games {
		if !store.KnownFeature("game_" + game) {
			t.Errorf("the game %q is not a feature", game)
		}
	}
}

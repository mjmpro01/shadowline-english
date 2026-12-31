package store

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// Which parts of the app learners open and use: the console's Features page.
// An open is a learner coming to a feature's screen, which the app says; a use
// is something done in it, which the API counts itself (Server.used).

// FeatureKind is what counts as using a feature.
type FeatureKind string

const (
	// FeatureDo is a screen with something to do on it.
	FeatureDo FeatureKind = "do"
	// FeatureView is a screen only to look at: opening it is using it.
	FeatureView FeatureKind = "view"
	// FeatureInline has no screen of its own: it is done from other screens,
	// so nothing can tell that it was seen and passed over.
	FeatureInline FeatureKind = "inline"
)

// Feature is one part of the app.
type Feature struct {
	Key   string
	Group string
	Kind  FeatureKind
}

// Features is every part of the app that is counted, in the console's order.
// The app's lib/features.ts says which screens belong to which, and the
// console names each in its own i18n: a new feature goes in all three.
var Features = []Feature{
	{"home", "study", FeatureView},
	{"path", "study", FeatureDo},
	{"review", "study", FeatureDo},
	{"daily_question", "study", FeatureInline},
	{"library", "video", FeatureView},
	{"shadowing", "video", FeatureDo},
	{"dub", "video", FeatureDo},
	{"dictation", "video", FeatureDo},
	{"lookup", "video", FeatureInline},
	{"follow", "video", FeatureInline},
	{"dialogues", "talk", FeatureDo},
	{"roleplay", "talk", FeatureDo},
	{"phrasebook", "talk", FeatureDo},
	{"tutor", "talk", FeatureInline},
	{"vocabulary", "words", FeatureDo},
	{"flashcards", "words", FeatureDo},
	{"daily_words", "words", FeatureDo},
	{"daily_dictation", "words", FeatureDo},
	{"toeic", "toeic", FeatureView},
	{"toeic_plan", "toeic", FeatureView},
	{"toeic_progress", "toeic", FeatureView},
	{"toeic_practice", "toeic", FeatureDo},
	{"toeic_words", "toeic", FeatureDo},
	{"tests", "toeic", FeatureDo},
	{"mocks", "toeic", FeatureDo},
	{"writing", "toeic", FeatureDo},
	{"speaking", "toeic", FeatureDo},
	{"games", "games", FeatureView},
	{"game_catch", "games", FeatureDo},
	{"game_build", "games", FeatureDo},
	{"game_match", "games", FeatureDo},
	{"game_hunt", "games", FeatureDo},
	{"game_cafe", "games", FeatureDo},
	{"game_ear", "games", FeatureDo},
	{"game_detective", "games", FeatureDo},
	{"game_look", "games", FeatureDo},
	{"game_escape", "games", FeatureDo},
	{"game_quests", "games", FeatureInline},
	{"arena", "arena", FeatureView},
	{"arena_tower", "arena", FeatureInline},
	{"arena_pvp", "arena", FeatureInline},
	{"arena_boss", "arena", FeatureInline},
	{"arena_daily", "arena", FeatureInline},
	{"train", "other", FeatureView},
	{"progress", "other", FeatureView},
	{"achievements", "other", FeatureView},
	{"profile", "other", FeatureView},
	{"reminders", "other", FeatureInline},
	{"guide", "other", FeatureView},
	{"blog", "other", FeatureView},
}

var featureKinds = func() map[string]FeatureKind {
	out := make(map[string]FeatureKind, len(Features))
	for _, f := range Features {
		out[f.Key] = f.Kind
	}
	return out
}()

// ErrNoFeature is a feature there is not, or one without a screen to open.
var ErrNoFeature = errors.New("no such feature")

// KnownFeature is whether there is a feature of that key.
func KnownFeature(key string) bool { return featureKinds[key] != "" }

// OpenedFeature counts a learner coming to a feature's screen.
func (s *Store) OpenedFeature(ctx context.Context, user uuid.UUID, key string, now time.Time) error {
	if kind := featureKinds[key]; kind == "" || kind == FeatureInline {
		return ErrNoFeature
	}
	return s.countFeature(ctx, user, key, 1, 0, now)
}

// UsedFeature counts a learner doing something in a feature.
func (s *Store) UsedFeature(ctx context.Context, user uuid.UUID, key string, now time.Time) error {
	if !KnownFeature(key) {
		return ErrNoFeature
	}
	return s.countFeature(ctx, user, key, 0, 1, now)
}

func (s *Store) countFeature(ctx context.Context, user uuid.UUID, key string, opens, uses int, now time.Time) error {
	day, _, _ := VietnamDay(now)
	_, err := s.pool.Exec(ctx, `
		insert into feature_days (user_id, feature, day, opens, uses) values ($1, $2, $3, $4, $5)
		on conflict (user_id, feature, day) do update
		set opens = feature_days.opens + excluded.opens, uses = feature_days.uses + excluded.uses`,
		user, key, day, opens, uses)
	return err
}

// FeatureDay is what a learner opened and used of one feature on one day: what
// their data export has of it.
type FeatureDay struct {
	Day     string `json:"day"`
	Feature string `json:"feature"`
	Opens   int    `json:"opens"`
	Uses    int    `json:"uses"`
}

// FeatureDaysOf is everything kept of what one learner opened and used.
func (s *Store) FeatureDaysOf(ctx context.Context, user uuid.UUID) ([]FeatureDay, error) {
	rows, err := s.pool.Query(ctx, `
		select to_char(day, 'YYYY-MM-DD'), feature, opens, uses from feature_days
		where user_id = $1 order by day, feature`, user)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[FeatureDay])
}

// FeatureUse is one feature over the period. Every count is of learners, apart
// from Uses.
type FeatureUse struct {
	Key   string      `json:"key"`
	Group string      `json:"group"`
	Kind  FeatureKind `json:"kind"`
	// Opened is who came to its screen, used or not; nil when it has none.
	Opened *int `json:"opened"`
	// Users is who used it, Uses how many times, and Returned how many of
	// them did on two days or more.
	Users    int `json:"users"`
	Uses     int `json:"uses"`
	Returned int `json:"returned"`
	// Before is Users over as many days before these; nil when it was not
	// being counted for all of them.
	Before *int `json:"before"`
	// LastDay is the last day anybody used it, ever; "" for never.
	LastDay string `json:"lastDay"`
}

// FeatureReport is the console's Features page. Admins are left out of every
// count: whoever builds the app opens all of it.
type FeatureReport struct {
	Today string `json:"today"`
	Days  int    `json:"days"`
	// Active is the learners who opened the app in the period, or used a
	// feature of it on a day it was left open into.
	Active int `json:"active"`
	// Since is the first day opens were counted; "" when none has been yet.
	Since    string       `json:"since"`
	Features []FeatureUse `json:"features"`
}

// FeatureReport is how much each feature was used in the last `days` days.
func (s *Store) FeatureReport(ctx context.Context, days int, now time.Time) (FeatureReport, error) {
	today, _, _ := VietnamDay(now)
	out := FeatureReport{Today: today, Days: days, Features: make([]FeatureUse, 0, len(Features))}
	views := []string{}
	for _, f := range Features {
		if f.Kind == FeatureView {
			views = append(views, f.Key)
		}
	}
	// Counted from before the whole of the period before this one.
	var whole bool
	type counts struct {
		opened, users, uses, returned, before int
		last                                  string
	}
	found := map[string]counts{}
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `
			select
			  (select count(*) from users u where not u.is_admin and (
			     exists (select 1 from user_days d where d.user_id = u.id and d.day > $1::date - $2::int)
			     or exists (select 1 from feature_days d where d.user_id = u.id and d.day > $1::date - $2::int)))::int,
			  coalesce(to_char(f.since, 'YYYY-MM-DD'), ''),
			  coalesce(f.since <= $1::date - 2 * $2::int + 1, false)
			from (select min(day) as since from feature_days where opens > 0) f`, today, days).
			Scan(&out.Active, &out.Since, &whole); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `
			with d as (
			  select f.user_id, f.feature, f.day, f.opens + f.uses as opened,
			         case when f.feature = any($3) then f.opens else f.uses end as used
			  from feature_days f join users u on u.id = f.user_id
			  where not u.is_admin
			),
			each as (
			  select feature, user_id,
			    coalesce(sum(opened) filter (where day > $1::date - $2::int), 0) as opened,
			    coalesce(sum(used) filter (where day > $1::date - $2::int), 0) as used,
			    count(*) filter (where used > 0 and day > $1::date - $2::int) as used_days,
			    coalesce(sum(used) filter (where day <= $1::date - $2::int and day > $1::date - 2 * $2::int), 0) as before,
			    max(day) filter (where used > 0) as last
			  from d group by feature, user_id
			)
			select feature,
			  count(*) filter (where opened > 0)::int,
			  count(*) filter (where used > 0)::int,
			  sum(used)::int,
			  count(*) filter (where used_days >= 2)::int,
			  count(*) filter (where before > 0)::int,
			  coalesce(to_char(max(last), 'YYYY-MM-DD'), '')
			from each group by feature`, today, days, views)
		if err != nil {
			return err
		}
		var key string
		var c counts
		_, err = pgx.ForEachRow(rows, []any{&key, &c.opened, &c.users, &c.uses, &c.returned, &c.before, &c.last}, func() error {
			found[key] = c
			return nil
		})
		return err
	})
	if err != nil {
		return FeatureReport{}, err
	}
	for _, f := range Features {
		c := found[f.Key]
		use := FeatureUse{Key: f.Key, Group: f.Group, Kind: f.Kind,
			Users: c.users, Uses: c.uses, Returned: c.returned, LastDay: c.last}
		if f.Kind != FeatureInline {
			use.Opened = &c.opened
		}
		// What was done before counting began was brought in from what each
		// feature keeps; opens, and words looked up, left nothing to bring.
		if whole || (f.Kind != FeatureView && f.Key != "lookup") {
			use.Before = &c.before
		}
		out.Features = append(out.Features, use)
	}
	return out, nil
}

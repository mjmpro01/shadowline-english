// Package writer is the blog's writer agent: it takes the most asked question
// topic, has the model write an article on it in Vietnamese and adapt it for
// English readers, checks both by rule and by a second read, and publishes
// them on the days and hour set in the console — or keeps them as drafts.
package writer

import (
	"slices"
	"time"

	"github.com/shadowline/server/internal/config"
	"github.com/shadowline/server/internal/store"
	"github.com/shadowline/server/internal/tutor"
)

// Vietnam is the clock the schedule runs on.
var Vietnam = func() *time.Location {
	if loc, err := time.LoadLocation("Asia/Ho_Chi_Minh"); err == nil {
		return loc
	}
	return time.FixedZone("ICT", 7*3600)
}()

// SlotFor is the publishing slot that is open at now, if any: today, when it
// is one of the publishing days and the hour has come. The slot is the day,
// at midnight on Vietnam's clock.
func SlotFor(s store.WriterSettings, now time.Time) (time.Time, bool) {
	local := now.In(Vietnam)
	weekday := int(local.Weekday())
	if weekday == 0 {
		weekday = 7
	}
	if !slices.Contains(s.PublishDays, weekday) || local.Hour() < s.PublishHour {
		return time.Time{}, false
	}
	return time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, Vietnam), true
}

// WeekStart is Monday 00:00 of now's week, on Vietnam's clock.
func WeekStart(now time.Time) time.Time {
	local := now.In(Vietnam)
	back := (int(local.Weekday()) + 6) % 7
	day := local.AddDate(0, 0, -back)
	return time.Date(day.Year(), day.Month(), day.Day(), 0, 0, 0, 0, Vietnam)
}

// DayStart is midnight of now's day, on Vietnam's clock.
func DayStart(now time.Time) time.Time {
	local := now.In(Vietnam)
	return time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, Vietnam)
}

// NextSlot is when the next publishing slot opens after now, for the console
// to show; zero when no day is set.
func NextSlot(s store.WriterSettings, now time.Time) time.Time {
	local := now.In(Vietnam)
	for i := 0; i < 8; i++ {
		day := local.AddDate(0, 0, i)
		at := time.Date(day.Year(), day.Month(), day.Day(), s.PublishHour, 0, 0, 0, Vietnam)
		weekday := int(at.Weekday())
		if weekday == 0 {
			weekday = 7
		}
		if slices.Contains(s.PublishDays, weekday) && at.After(now) {
			return at
		}
	}
	return time.Time{}
}

// FromConfig is the writer as the configuration sets it up: the tutor's
// endpoint and key, the writer's own model when one is named, and its cap.
// Its Model is nil when there is no key.
func FromConfig(st *store.Store, cfg config.Config) *Writer {
	w := &Writer{Store: st, DailyTokens: cfg.WriterDailyTokens}
	if cfg.TutorAPIKey == "" {
		return w
	}
	model := cfg.WriterModel
	if model == "" {
		model = cfg.TutorModel
	}
	w.Model = &tutor.Client{BaseURL: cfg.TutorAPIURL, APIKey: cfg.TutorAPIKey, Model: model}
	return w
}

package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shadowline/server/internal/toeicplan"
)

// Kế hoạch ôn TOEIC: a few tasks a day, worked out from the target, the day of
// the exam and what goes worst (internal/toeicplan). A task is done when the
// learner has done that thing today, however they came to it.

// toeicAhead is how many days after today are shown.
const toeicAhead = 6

// ToeicPlanTask is a task and how far it is done.
type ToeicPlanTask struct {
	toeicplan.Task
	Got  int  `json:"got"`
	Done bool `json:"done"`
}

// ToeicPlanDay is a day of the week and how much of its plan was done; none
// was made on a day the learner did not come.
type ToeicPlanDay struct {
	Day     string `json:"day"`
	Planned int    `json:"planned"`
	Done    int    `json:"done"`
}

// ToeicPlanAhead is a day to come, as it looks now.
type ToeicPlanAhead struct {
	Day   string           `json:"day"`
	Tasks []toeicplan.Task `json:"tasks"`
}

// ToeicPlan is today's plan, the week so far and the days ahead.
type ToeicPlan struct {
	Day      string           `json:"day"`
	Goal     ToeicGoal        `json:"goal"`
	DaysLeft *int             `json:"daysLeft"`
	Minutes  int              `json:"minutes"`
	Tasks    []ToeicPlanTask  `json:"tasks"`
	Week     []ToeicPlanDay   `json:"week"`
	Ahead    []ToeicPlanAhead `json:"ahead"`
}

// ToeicPlan is a learner's plan, made for the day the first time it is asked
// for. Tutor is whether there is one to mark writing and the mock tests.
func (s *Store) ToeicPlan(ctx context.Context, user uuid.UUID, tutor bool, now time.Time) (ToeicPlan, error) {
	day, start, end := VietnamDay(now)
	out := ToeicPlan{Day: day}
	in, err := s.toeicPlanInput(ctx, user, tutor, now)
	if err != nil {
		return out, err
	}
	out.Goal, out.DaysLeft, out.Minutes = in.goal, in.daysLeft, in.Minutes

	// What an earlier day got done is settled now, while it can still be told.
	monday := start.AddDate(0, 0, -(int(start.Weekday())+6)%7)
	rows, err := s.pool.Query(ctx, `
		select to_char(day, 'YYYY-MM-DD'), tasks from toeic_plans
		where user_id = $1 and day >= $2::text::date and day <= $3::text::date order by day`,
		user, monday.Format(dayLayout), day)
	if err != nil {
		return out, err
	}
	type kept struct {
		day   string
		tasks []toeicplan.Task
	}
	plans, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (kept, error) {
		var k kept
		var raw []byte
		if err := row.Scan(&k.day, &raw); err != nil {
			return k, err
		}
		return k, json.Unmarshal(raw, &k.tasks)
	})
	if err != nil {
		return out, err
	}

	if len(plans) == 0 || plans[len(plans)-1].day != day {
		tasks := toeicplan.Day(in.Input, nil)
		if tasks, err = s.keepToeicPlan(ctx, user, day, tasks); err != nil {
			return out, err
		}
		plans = append(plans, kept{day, tasks})
	}

	out.Week = []ToeicPlanDay{}
	for at := monday; at.Before(end); at = at.AddDate(0, 0, 1) {
		one := ToeicPlanDay{Day: at.Format(dayLayout)}
		if i := slices.IndexFunc(plans, func(k kept) bool { return k.day == one.Day }); i >= 0 {
			tasks, err := s.toeicDone(ctx, user, plans[i].tasks, at, at.AddDate(0, 0, 1))
			if err != nil {
				return out, err
			}
			if one.Day == day {
				// Mistakes put right elsewhere leave nothing to review.
				for j := range tasks {
					if tasks[j].Kind == toeicplan.Mistakes && !in.MistakesDue {
						tasks[j].Done, tasks[j].Got = true, 1
					}
				}
				out.Tasks = tasks
			}
			done := 0
			for _, t := range tasks {
				if t.Done {
					done++
				}
			}
			one.Planned = len(tasks)
			// A set practised again later no longer says it was done then.
			if err := s.pool.QueryRow(ctx, `
				update toeic_plans set done = greatest(done, $3) where user_id = $1 and day = $2::text::date returning least(done, $4)`,
				user, one.Day, done, len(tasks)).Scan(&one.Done); err != nil && !errors.Is(err, pgx.ErrNoRows) {
				return out, err
			}
		}
		out.Week = append(out.Week, one)
	}

	out.Ahead = []ToeicPlanAhead{}
	for i, tasks := range toeicplan.Ahead(in.Input, plans[len(plans)-1].tasks, toeicAhead) {
		out.Ahead = append(out.Ahead, ToeicPlanAhead{Day: start.AddDate(0, 0, i+1).Format(dayLayout), Tasks: tasks})
	}
	return out, nil
}

// keepToeicPlan stores a day's tasks, and answers with those that stand: two
// tabs opened at once have one plan.
func (s *Store) keepToeicPlan(ctx context.Context, user uuid.UUID, day string, tasks []toeicplan.Task) ([]toeicplan.Task, error) {
	raw, err := json.Marshal(tasks)
	if err != nil {
		return nil, err
	}
	if _, err := s.pool.Exec(ctx, `
		insert into toeic_plans (user_id, day, tasks) values ($1, $2::text::date, $3) on conflict do nothing`,
		user, day, raw); err != nil {
		return nil, err
	}
	if err := s.pool.QueryRow(ctx, `select tasks from toeic_plans where user_id = $1 and day = $2::text::date`,
		user, day).Scan(&raw); err != nil {
		return nil, err
	}
	var out []toeicplan.Task
	return out, json.Unmarshal(raw, &out)
}

// ReplanToeic makes today's plan again after the target changed, keeping what
// is done already. A day not planned yet is left so.
func (s *Store) ReplanToeic(ctx context.Context, user uuid.UUID, tutor bool, now time.Time) error {
	day, start, end := VietnamDay(now)
	var raw []byte
	err := s.pool.QueryRow(ctx, `select tasks from toeic_plans where user_id = $1 and day = $2::text::date`, user, day).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	var old []toeicplan.Task
	if err := json.Unmarshal(raw, &old); err != nil {
		return err
	}
	tasks, err := s.toeicDone(ctx, user, old, start, end)
	if err != nil {
		return err
	}
	keep := []toeicplan.Task{}
	for _, t := range tasks {
		if t.Done {
			keep = append(keep, t.Task)
		}
	}
	in, err := s.toeicPlanInput(ctx, user, tutor, now)
	if err != nil {
		return err
	}
	if raw, err = json.Marshal(toeicplan.Day(in.Input, keep)); err != nil {
		return err
	}
	_, err = s.pool.Exec(ctx, `update toeic_plans set tasks = $3, done = $4 where user_id = $1 and day = $2::text::date`,
		user, day, raw, len(keep))
	return err
}

type toeicPlanInput struct {
	toeicplan.Input
	goal     ToeicGoal
	daysLeft *int
}

// toeicPlanInput gathers what a day is worked out from.
func (s *Store) toeicPlanInput(ctx context.Context, user uuid.UUID, tutor bool, now time.Time) (toeicPlanInput, error) {
	var in toeicPlanInput
	progress, err := s.ToeicProgress(ctx, user, now)
	if err != nil {
		return in, err
	}
	day, start, _ := VietnamDay(now)
	in.goal, in.daysLeft = progress.Goal, progress.DaysLeft
	in.Day = daysBetween("2020-01-01", day)
	in.Minutes = toeicplan.DefaultMinutes
	if in.goal.Minutes != nil {
		in.Minutes = *in.goal.Minutes
	}
	if in.daysLeft != nil && *in.daysLeft >= 0 {
		in.DaysLeft = in.daysLeft
	}
	in.Speaking = in.goal.Speaking != nil
	in.Writing = in.goal.Writing != nil && tutor
	in.ListeningReading = in.goal.ListeningReading != nil || (!in.Speaking && !in.Writing)
	in.Mocks = tutor

	for _, score := range progress.Scores {
		scored, _, _ := VietnamDay(score.At)
		days := daysBetween(scored, day)
		switch score.Skill {
		case "speaking":
			in.SinceSpeaking = &days
		case "writing":
			in.SinceWriting = &days
		default:
			in.SinceTest = &days
		}
	}

	cards, err := s.ToeicPartCards(ctx, user)
	if err != nil {
		return in, err
	}
	for _, c := range cards {
		p := toeicplan.PartRecord{Part: c.Part, Need: min(toeicPartSet[c.Part], c.Items), Got: c.Got, Of: c.Asked}
		if i := slices.IndexFunc(progress.Parts, func(o ToeicPart) bool { return o.Part == fmt.Sprint("p", c.Part) }); i >= 0 {
			p.Got += progress.Parts[i].Got
			p.Of += progress.Parts[i].Of
		}
		in.Parts = append(in.Parts, p)
	}

	topics, err := s.ToeicTopics(ctx, user, now)
	if err != nil {
		return in, err
	}
	// The topic begun and nearest its end, else the first.
	most := -1
	for _, t := range topics {
		if t.Started < t.Total && t.Started > most {
			in.Topic, most = t.Topic, t.Started
		}
	}

	due, err := s.MistakesDue(ctx, user, now)
	if err != nil {
		return in, err
	}
	in.MistakesDue = due > 0

	// The tests taken least, in their order.
	rows, err := s.pool.Query(ctx, `
		select t.id, coalesce(t.sections->>'form', '') = 'full' from bank_tests t
		left join bank_attempts a on a.test_id = t.id and a.user_id = $1
		where t.level = 'TOEIC' group by t.id order by count(a.id), t.position`, user)
	if err != nil {
		return in, err
	}
	var id string
	var full bool
	if _, err := pgx.ForEachRow(rows, []any{&id, &full}, func() error {
		if full && in.Full == "" {
			in.Full = id
		} else if !full && in.Mini == "" {
			in.Mini = id
		}
		return nil
	}); err != nil {
		return in, err
	}

	var raw []byte
	err = s.pool.QueryRow(ctx, `select tasks from toeic_plans where user_id = $1 and day = $2::text::date`,
		user, start.AddDate(0, 0, -1).Format(dayLayout)).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return in, nil
	}
	if err != nil {
		return in, err
	}
	var yesterday []toeicplan.Task
	if err := json.Unmarshal(raw, &yesterday); err != nil {
		return in, err
	}
	in.TestYesterday = slices.ContainsFunc(yesterday, toeicplan.Task.IsTest)
	return in, nil
}

// toeicDone is how far each task was done between two times.
func (s *Store) toeicDone(ctx context.Context, user uuid.UUID, tasks []toeicplan.Task, start, end time.Time) ([]ToeicPlanTask, error) {
	rows, err := s.pool.Query(ctx, `
		select kind, 0, count(*)::int from learning_events
		where user_id = $1 and kind in ($4, $5) and at >= $2 and at < $3 group by kind
		union all
		select 'part', m.part, count(distinct p.item_id)::int from toeic_practice p join (`+miniItems+`) m on m.id = p.item_id
		where p.user_id = $1 and p.last_at >= $2 and p.last_at < $3 group by m.part
		union all
		select 'test', 0, count(*)::int from bank_attempts a join bank_tests t on t.id = a.test_id
		where a.user_id = $1 and t.level = 'TOEIC' and a.finished_at >= $2 and a.finished_at < $3
		union all
		select 'speaking', 0, count(*)::int from speakings
		where user_id = $1 and mock_id is null and created_at >= $2 and created_at < $3
		union all
		select 'writing', 0, count(*)::int from writings where user_id = $1 and created_at >= $2 and created_at < $3
		union all
		select 'mock_' || skill, 0, count(*)::int from mocks
		where user_id = $1 and status = 'marked' and marked_at >= $2 and marked_at < $3 group by skill`,
		user, start, end, ActMistakeReview, ActToeicWords)
	if err != nil {
		return nil, err
	}
	type key struct {
		kind string
		part int
	}
	did := map[key]int{}
	var k key
	var n int
	if _, err := pgx.ForEachRow(rows, []any{&k.kind, &k.part, &n}, func() error {
		did[k] = n
		return nil
	}); err != nil {
		return nil, err
	}
	as := map[string]string{
		toeicplan.Mistakes: ActMistakeReview, toeicplan.Words: ActToeicWords, toeicplan.Part: "part", toeicplan.Test: "test",
		toeicplan.Speaking: "speaking", toeicplan.Writing: "writing",
		toeicplan.MockSpeaking: "mock_speaking", toeicplan.MockWriting: "mock_writing",
	}
	out := []ToeicPlanTask{}
	for _, t := range tasks {
		got := min(did[key{as[t.Kind], t.Part}], t.Need)
		out = append(out, ToeicPlanTask{Task: t, Got: got, Done: got >= t.Need})
	}
	return out, nil
}

package store

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shadowline/server/internal/bank"
	"github.com/shadowline/server/internal/toeicplan"
)

// Tiến bộ TOEIC: a learner's target, every estimated score so far in the four
// skills, and how each kind of question has gone lately.

// ErrBadToeicGoal is a target the exam does not give, or a date that is not a
// day soon enough to be an exam's.
var ErrBadToeicGoal = errors.New("a TOEIC target is up to 990 for listening and reading, up to 200 for speaking and writing, a date within three years, and 15, 30 or 60 minutes a day")

// ToeicGoal is what a learner is aiming at; nil where they have not said.
type ToeicGoal struct {
	ListeningReading *int `json:"listeningReading"`
	Speaking         *int `json:"speaking"`
	Writing          *int `json:"writing"`
	// ExamOn is the day of the exam, as 2006-01-02.
	ExamOn *string `json:"examOn"`
	// Minutes is how long they mean to study a day: 15, 30 or 60.
	Minutes *int `json:"minutes"`
}

// ToeicScore is one estimated score.
type ToeicScore struct {
	Skill string    `json:"skill"`
	Score int       `json:"score"`
	At    time.Time `json:"at"`
	// Mini is a mini test's: fewer questions, so a rougher estimate.
	Mini bool `json:"mini"`
}

// ToeicPart is how a kind of question has gone over the last tests that asked
// it: right answers for listening and reading, points for the rest.
type ToeicPart struct {
	Skill string `json:"skill"`
	Part  string `json:"part"`
	Got   int    `json:"got"`
	Of    int    `json:"of"`
}

// ToeicProgress is the whole of it.
type ToeicProgress struct {
	Goal ToeicGoal `json:"goal"`
	// DaysLeft is the days until the exam, in Vietnam; negative once it is past.
	DaysLeft *int `json:"daysLeft"`
	// Scores is oldest first.
	Scores []ToeicScore `json:"scores"`
	Parts  []ToeicPart  `json:"parts"`
}

const (
	// toeicTests is how many tests of each sort are looked back over.
	toeicTests = 60
	// toeicRecent is how many tests a kind of question is judged on.
	toeicRecent = 5
)

// toeicSitting is one test as the progress counts it.
type toeicSitting struct {
	scores []ToeicScore
	parts  []ToeicPart
}

// bankSitting reads a listening and reading test's marks. A half that was not
// taken has no score and no parts.
func bankSitting(marked bank.Marked, at time.Time, mini bool) toeicSitting {
	var out toeicSitting
	if marked.Score == nil {
		return out
	}
	if marked.Score.Listening > 0 {
		out.scores = append(out.scores, ToeicScore{Skill: "listening", Score: marked.Score.Listening, At: at, Mini: mini})
	}
	if marked.Score.Reading > 0 {
		out.scores = append(out.scores, ToeicScore{Skill: "reading", Score: marked.Score.Reading, At: at, Mini: mini})
	}
	for _, s := range marked.Sections {
		skill := "listening"
		if s.Name >= "p5" {
			skill = "reading"
		}
		out.parts = append(out.parts, ToeicPart{Skill: skill, Part: s.Name, Got: s.Right, Of: s.Total})
	}
	return out
}

// recentParts adds up each kind of question over the last tests that asked it.
// The sittings come latest first.
func recentParts(sittings []toeicSitting) []ToeicPart {
	out := []ToeicPart{}
	seen := map[string]int{}
	for _, s := range sittings {
		in := map[string]bool{}
		for _, p := range s.parts {
			if p.Of <= 0 {
				continue
			}
			key := p.Skill + "/" + p.Part
			if !in[key] {
				in[key] = true
				seen[key]++
			}
			if seen[key] > toeicRecent {
				continue
			}
			i := slices.IndexFunc(out, func(o ToeicPart) bool { return o.Skill == p.Skill && o.Part == p.Part })
			if i < 0 {
				out = append(out, p)
				continue
			}
			out[i].Got += p.Got
			out[i].Of += p.Of
		}
	}
	return out
}

// ToeicProgress is a learner's target, scores and kinds of question.
func (s *Store) ToeicProgress(ctx context.Context, user uuid.UUID, now time.Time) (ToeicProgress, error) {
	out := ToeicProgress{Scores: []ToeicScore{}}
	var err error
	if out.Goal, err = s.ToeicGoal(ctx, user); err != nil {
		return out, err
	}
	if out.Goal.ExamOn != nil {
		exam, err := time.ParseInLocation(dayLayout, *out.Goal.ExamOn, vietnamZone)
		if err != nil {
			return out, err
		}
		_, today, _ := VietnamDay(now)
		days := int(exam.Sub(today).Hours() / 24)
		out.DaysLeft = &days
	}

	rows, err := s.pool.Query(ctx, `
		select a.marked, a.finished_at, coalesce(t.sections->>'form', '') <> 'full'
		from bank_attempts a join bank_tests t on t.id = a.test_id
		where a.user_id = $1 and t.level = 'TOEIC'
		order by a.finished_at desc limit $2`, user, toeicTests)
	if err != nil {
		return out, err
	}
	sittings, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (toeicSitting, error) {
		var raw []byte
		var at time.Time
		var mini bool
		var marked bank.Marked
		if err := row.Scan(&raw, &at, &mini); err != nil {
			return toeicSitting{}, err
		}
		if err := json.Unmarshal(raw, &marked); err != nil {
			return toeicSitting{}, err
		}
		return bankSitting(marked, at, mini), nil
	})
	if err != nil {
		return out, err
	}

	rows, err = s.pool.Query(ctx, `
		select skill, score, report, marked_at from mocks
		where user_id = $1 and status = 'marked' and score is not null
		order by marked_at desc limit $2`, user, toeicTests)
	if err != nil {
		return out, err
	}
	mocks, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (toeicSitting, error) {
		var one toeicSitting
		var score ToeicScore
		var raw []byte
		if err := row.Scan(&score.Skill, &score.Score, &raw, &score.At); err != nil {
			return one, err
		}
		var report struct {
			Items []struct {
				Kind    string `json:"kind"`
				Score   int    `json:"score"`
				Max     int    `json:"max"`
				Missing string `json:"missing"`
			} `json:"items"`
		}
		if err := json.Unmarshal(raw, &report); err != nil {
			return one, err
		}
		one.scores = []ToeicScore{score}
		for _, it := range report.Items {
			// A recording the machine lost says nothing of the learner.
			if it.Missing != "failed" {
				one.parts = append(one.parts, ToeicPart{Skill: score.Skill, Part: it.Kind, Got: it.Score, Of: it.Max})
			}
		}
		return one, nil
	})
	if err != nil {
		return out, err
	}

	sittings = append(sittings, mocks...)
	out.Parts = recentParts(sittings)
	for _, one := range sittings {
		out.Scores = append(out.Scores, one.scores...)
	}
	slices.SortStableFunc(out.Scores, func(a, b ToeicScore) int { return a.At.Compare(b.At) })
	return out, nil
}

// ToeicGoal is a learner's target, empty before they set one.
func (s *Store) ToeicGoal(ctx context.Context, user uuid.UUID) (ToeicGoal, error) {
	var g ToeicGoal
	err := s.pool.QueryRow(ctx, `
		select listening_reading, speaking, writing, to_char(exam_on, 'YYYY-MM-DD'), daily_minutes
		from toeic_goals where user_id = $1`, user).
		Scan(&g.ListeningReading, &g.Speaking, &g.Writing, &g.ExamOn, &g.Minutes)
	if errors.Is(err, pgx.ErrNoRows) {
		return ToeicGoal{}, nil
	}
	return g, err
}

// SetToeicGoal replaces a learner's target.
func (s *Store) SetToeicGoal(ctx context.Context, user uuid.UUID, g ToeicGoal, now time.Time) error {
	within := func(n *int, most int) bool { return n == nil || (*n >= 10 && *n <= most) }
	if !within(g.ListeningReading, 990) || !within(g.Speaking, 200) || !within(g.Writing, 200) {
		return ErrBadToeicGoal
	}
	if g.Minutes != nil && !slices.Contains(toeicplan.Minutes, *g.Minutes) {
		return ErrBadToeicGoal
	}
	if g.ExamOn != nil {
		// A day gone by is let through: the target may be changed after the exam.
		day, err := time.Parse(dayLayout, *g.ExamOn)
		if err != nil || day.Year() < 2020 || day.After(now.AddDate(3, 0, 0)) {
			return ErrBadToeicGoal
		}
	}
	_, err := s.pool.Exec(ctx, `
		insert into toeic_goals (user_id, listening_reading, speaking, writing, exam_on, daily_minutes)
		values ($1, $2, $3, $4, $5::text::date, $6)
		on conflict (user_id) do update set listening_reading = excluded.listening_reading,
			speaking = excluded.speaking, writing = excluded.writing, exam_on = excluded.exam_on,
			daily_minutes = excluded.daily_minutes, updated_at = now()`,
		user, g.ListeningReading, g.Speaking, g.Writing, g.ExamOn, g.Minutes)
	return err
}

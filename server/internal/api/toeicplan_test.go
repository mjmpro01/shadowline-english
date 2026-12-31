package api_test

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/shadowline/server/internal/store"
)

func TestTheTOEICPlanIsKeptForTheDayAndTicksItselfOff(t *testing.T) {
	h := newHarness(t)
	expectStatus(t, h.anonymous().do("GET", "/api/toeic/plan", "", nil), http.StatusUnauthorized)
	learner := h.login("learner@example.com")
	user := h.userID(t, "learner@example.com")
	plan := func() store.ToeicPlan {
		t.Helper()
		return expect[store.ToeicPlan](t, learner.do("GET", "/api/toeic/plan", "", nil), http.StatusOK)
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := h.pool.Exec(context.Background(), query, args...); err != nil {
			t.Fatal(err)
		}
	}
	today, start, _ := store.VietnamDay(time.Now())

	// With no test behind them, a learner starts with one.
	p := plan()
	if p.Day != today || p.Minutes != 30 || p.DaysLeft != nil || len(p.Tasks) != 1 || p.Tasks[0].Kind != "test" || p.Tasks[0].Test != "toeic-t1" ||
		p.Tasks[0].Done || len(p.Ahead) != 6 || p.Ahead[0].Tasks[0].Kind != "part" {
		t.Fatalf("the first plan: %+v", p)
	}
	last := p.Week[len(p.Week)-1]
	if last.Day != today || last.Planned != 1 || last.Done != 0 {
		t.Fatalf("the week: %+v", p.Week)
	}

	// Taking any of them does it, and the plan stays as it was.
	exec(`insert into bank_attempts (user_id, test_id, attempt_key, answers, marked, total)
		values ($1, 'toeic-t2', gen_random_uuid(), '{}', '{"sections": [{"name": "p7", "right": 0, "total": 10}, {"name": "p3", "right": 9, "total": 9}],
		"score": {"listening": 300, "reading": 200}}', 500)`, user)
	p = plan()
	if len(p.Tasks) != 1 || !p.Tasks[0].Done || p.Week[len(p.Week)-1].Done != 1 {
		t.Fatalf("after the test: %+v", p)
	}

	// More time makes the day longer, and keeps what is done.
	exam, _, _ := store.VietnamDay(time.Now().AddDate(0, 0, 3))
	expectStatus(t, learner.json("PUT", "/api/toeic/goal", map[string]any{"listeningReading": 700, "examOn": exam, "minutes": 60}), http.StatusOK)
	p = plan()
	if p.Minutes != 60 || *p.DaysLeft != 3 || len(p.Tasks) != 4 || !p.Tasks[0].Done || p.Tasks[1].Kind != "part" || p.Tasks[1].Done || len(p.Ahead) != 3 {
		t.Fatalf("with an hour: %+v", p)
	}
	if exam := p.Ahead[2]; exam.Tasks == nil || len(exam.Tasks) != 0 {
		t.Fatalf("the day of the exam: %+v", exam)
	}

	// A part is done by the set, counted as it goes.
	part := p.Tasks[1]
	practise := func(n int) {
		exec(`insert into toeic_practice (user_id, item_id, got, asked, last_at)
			select $1, x.id, 1, 1, now() from bank_tests t, jsonb_array_elements_text(t.sections->'parts'->$2) x(id)
			where t.level = 'TOEIC' and coalesce(t.sections->>'form', '') <> 'full' order by x.id limit $3
			on conflict do nothing`, user, string(rune('0'+part.Part)), n)
	}
	practise(1)
	if one := plan().Tasks[1]; one.Got != 1 || one.Done || one.Need < 2 {
		t.Fatalf("one item in: %+v", one)
	}
	practise(part.Need)
	if one := plan().Tasks[1]; !one.Done || one.Got != one.Need {
		t.Fatalf("a set: %+v", one)
	}

	// Yesterday's test, not taken, is not asked for again today.
	other := h.login("other@example.com")
	exec(`insert into toeic_plans (user_id, day, tasks) values ($1, $2::text::date, '[{"kind": "test", "test": "toeic-t1", "minutes": 30, "need": 1}]')`,
		h.userID(t, "other@example.com"), start.AddDate(0, 0, -1).Format("2006-01-02"))
	p = expect[store.ToeicPlan](t, other.do("GET", "/api/toeic/plan", "", nil), http.StatusOK)
	if len(p.Tasks) != 3 || p.Tasks[0].Kind != "part" || p.Ahead[0].Tasks[0].Kind != "test" {
		t.Fatalf("after a test put off: %+v", p)
	}
}

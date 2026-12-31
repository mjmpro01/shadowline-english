package api_test

import (
	"context"
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/shadowline/server/internal/store"
)

func TestTOEICProgressAddsUpTheTestsSoFar(t *testing.T) {
	h := newHarness(t)
	learner := h.login("learner@example.com")
	get := func(c *client) store.ToeicProgress {
		t.Helper()
		return expect[store.ToeicProgress](t, c.do("GET", "/api/toeic/progress", "", nil), http.StatusOK)
	}
	if p := get(learner); p.Scores == nil || len(p.Scores) != 0 || p.Parts == nil || len(p.Parts) != 0 || p.DaysLeft != nil || p.Goal != (store.ToeicGoal{}) {
		t.Fatalf("before any test: %+v", p)
	}

	add := func(query string, args ...any) {
		t.Helper()
		if _, err := h.pool.Exec(context.Background(), query, args...); err != nil {
			t.Fatal(err)
		}
	}
	const attempt = `insert into bank_attempts (user_id, test_id, attempt_key, finished_at, answers, marked, total)
		select id, $1, gen_random_uuid(), $2::timestamptz, '{}', $3::jsonb, $4 from users where email = 'learner@example.com'`
	at := time.Now().Add(-240 * time.Hour)
	// Six mini tests: the oldest is too old to say what is weak now.
	for i := range 6 {
		right := 7
		if i == 0 {
			right = 0
		}
		add(attempt, "toeic-t1", at.Add(time.Duration(i)*time.Hour), fmt.Sprintf(`{"sections":
			[{"name": "p2", "right": %d, "total": 7, "counted": true}, {"name": "p5", "right": 3, "total": 12, "counted": true}],
			"score": {"listening": %d, "reading": 100}}`, right, 200+i), 300+i)
	}
	// A half of a full test, and a level test, which is not a TOEIC score.
	add(attempt, "toeic-full-1", at.Add(24*time.Hour), `{"sections": [{"name": "p2", "right": 5, "total": 25, "counted": true}],
		"score": {"listening": 300, "reading": 0, "half": "listening"}}`, 300)
	add(attempt, "a1-t1", at.Add(25*time.Hour), `{"sections": [{"name": "gv", "right": 1, "total": 10}]}`, 10)
	add(`insert into mocks (user_id, paper, skill, status, score, marked_at, report)
		select id, 'speaking-1', 'speaking', 'marked', 120, $1::timestamptz, '{"items": [
			{"kind": "read", "score": 3, "max": 3}, {"kind": "read", "score": 1, "max": 3},
			{"kind": "photo", "score": 0, "max": 3, "missing": "failed"}]}'
		from users where email = 'learner@example.com'`, at.Add(-time.Hour))
	add(`insert into mocks (user_id, paper, skill) select id, 'writing-1', 'writing' from users where email = 'learner@example.com'`)

	p := get(learner)
	// Six of each half, one half alone, one speaking.
	if len(p.Scores) != 14 || p.Scores[0].Skill != "speaking" || p.Scores[0].Score != 120 ||
		p.Scores[13].Score != 300 || p.Scores[13].Mini || !p.Scores[12].Mini {
		t.Fatalf("the scores: %+v", p.Scores)
	}
	parts := map[string]string{}
	for _, one := range p.Parts {
		parts[one.Skill+" "+one.Part] = fmt.Sprintf("%d/%d", one.Got, one.Of)
	}
	// Part 2: the half's 5/25 and the last four mini tests.
	want := map[string]string{"listening p2": "33/53", "reading p5": "15/60", "speaking read": "4/6"}
	if fmt.Sprint(parts) != fmt.Sprint(want) {
		t.Fatalf("the parts: %v, want %v", parts, want)
	}
	if p := get(h.login("other@example.com")); len(p.Scores) != 0 {
		t.Fatalf("another learner sees %+v", p.Scores)
	}
}

func TestATOEICGoalIsSetChangedAndCleared(t *testing.T) {
	h := newHarness(t)
	learner := h.login("learner@example.com")
	put := func(body map[string]any) *http.Response { return learner.json("PUT", "/api/toeic/goal", body) }
	exam, _, _ := store.VietnamDay(time.Now().AddDate(0, 0, 30))

	p := expect[store.ToeicProgress](t, put(map[string]any{"listeningReading": 750, "speaking": 150, "examOn": exam}), http.StatusOK)
	if *p.Goal.ListeningReading != 750 || *p.Goal.Speaking != 150 || p.Goal.Writing != nil || *p.Goal.ExamOn != exam || *p.DaysLeft != 30 {
		t.Fatalf("the goal: %+v", p)
	}
	for _, bad := range []map[string]any{{"listeningReading": 1000}, {"speaking": 210}, {"writing": 0}, {"examOn": "soon"}, {"examOn": "2099-01-01"}, {"minutes": 20}} {
		expectCode(t, put(bad), http.StatusBadRequest, "toeic.goal")
	}
	p = expect[store.ToeicProgress](t, put(map[string]any{}), http.StatusOK)
	if p.Goal != (store.ToeicGoal{}) || p.DaysLeft != nil {
		t.Fatalf("cleared: %+v", p)
	}
	expectStatus(t, h.anonymous().do("GET", "/api/toeic/progress", "", nil), http.StatusUnauthorized)
}

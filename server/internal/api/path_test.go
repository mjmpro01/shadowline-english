package api_test

import (
	"context"
	"net/http"
	"strings"
	"sync"
	"testing"
)

// The learning path: where a learner starts, lessons opening in order, stars,
// words into the vocabulary, the stage exam that opens the next stage, and
// testing out of a stage not yet reached.

type pathLessonJSON struct {
	ID     string `json:"id"`
	Done   bool   `json:"done"`
	Stars  int    `json:"stars"`
	Locked bool   `json:"locked"`
}

type pathStageJSON struct {
	ID      string           `json:"id"`
	Level   string           `json:"level"`
	State   string           `json:"state"`
	Lessons []pathLessonJSON `json:"lessons"`
	Exam    struct {
		Open   bool `json:"open"`
		Best   int  `json:"best"`
		Passed bool `json:"passed"`
	} `json:"exam"`
}

type pathJSON struct {
	Start  string          `json:"start"`
	Stages []pathStageJSON `json:"stages"`
	Next   *struct {
		Kind     string `json:"kind"`
		Stage    string `json:"stage"`
		Lesson   string `json:"lesson"`
		Position int    `json:"position"`
	} `json:"next"`
	Level     string `json:"level"`
	Done      int    `json:"done"`
	Total     int    `json:"total"`
	DoneToday int    `json:"doneToday"`
}

type lessonFinishJSON struct {
	Passed bool `json:"passed"`
	Stars  int  `json:"stars"`
	Best   int  `json:"best"`
	First  bool `json:"first"`
	Added  int  `json:"added"`
}

func stageOf(p pathJSON, id string) pathStageJSON {
	for _, s := range p.Stages {
		if s.ID == id {
			return s
		}
	}
	return pathStageJSON{}
}

func finishLesson(t *testing.T, c *client, id string, score int) lessonFinishJSON {
	t.Helper()
	return expect[lessonFinishJSON](t, c.json("POST", "/api/path/lessons/"+id+"/finish", map[string]any{"score": score}), http.StatusOK)
}

func TestTheLearningPathOpensLessonByLesson(t *testing.T) {
	h := newHarness(t)
	c := h.login("path@example.com")

	p := expect[pathJSON](t, c.do("GET", "/api/path", "", nil), http.StatusOK)
	if p.Start != "" || p.Next != nil || len(p.Stages) != 6 || p.Total < 18 {
		t.Fatalf("before choosing: %+v", p)
	}
	expectStatus(t, c.json("PUT", "/api/path/start", map[string]any{"stage": "nowhere"}), http.StatusNotFound)
	p = expect[pathJSON](t, c.json("PUT", "/api/path/start", map[string]any{"stage": "zero"}), http.StatusOK)
	zero := stageOf(p, "zero")
	if zero.State != "current" || zero.Lessons[0].Locked || !zero.Lessons[1].Locked || stageOf(p, "a1").State != "locked" {
		t.Fatalf("at the start: %+v", zero)
	}
	if p.Next == nil || p.Next.Kind != "lesson" || p.Next.Lesson != "zero-01" || p.Next.Position != 1 || p.Level != "A0" {
		t.Fatalf("next: %+v", p.Next)
	}
	// Testing out of A1 is open; A1's lessons are not.
	if !stageOf(p, "a1").Exam.Open || !stageOf(p, "a1").Lessons[0].Locked || stageOf(p, "a2").Exam.Open {
		t.Fatalf("a1: %+v", stageOf(p, "a1"))
	}

	// A lesson to play: its words from the word bank, its dialogue.
	lesson := expect[struct {
		ID       string `json:"id"`
		Position int    `json:"position"`
		Count    int    `json:"count"`
		Entries  []struct {
			Word      string `json:"word"`
			MeaningVi string `json:"meaningVi"`
			Example   string `json:"example"`
		} `json:"entries"`
		Dialogue struct {
			Lines []struct{ En, Vi string } `json:"lines"`
		} `json:"dialogue"`
		Dictation  []int  `json:"dictation"`
		NextLesson string `json:"nextLesson"`
	}](t, c.do("GET", "/api/path/lessons/zero-01", "", nil), http.StatusOK)
	if lesson.Position != 1 || lesson.Count != 8 || len(lesson.Entries) < 6 || len(lesson.Dialogue.Lines) < 4 || lesson.NextLesson != "zero-02" {
		t.Fatalf("the lesson: %+v", lesson)
	}
	for _, e := range lesson.Entries {
		if e.MeaningVi == "" || e.Example == "" {
			t.Fatalf("a word without its meaning: %+v", e)
		}
	}
	expectCode(t, c.do("GET", "/api/path/lessons/zero-02", "", nil), http.StatusForbidden, "path.locked")
	expectCode(t, c.json("POST", "/api/path/lessons/zero-02/finish", map[string]any{"score": 100}), http.StatusForbidden, "path.locked")
	expectCode(t, c.json("POST", "/api/path/lessons/zero-01/finish", map[string]any{"score": 101}), http.StatusBadRequest, "path.badScore")

	// Below the pass mark: nothing opens.
	if got := finishLesson(t, c, "zero-01", 60); got.Passed || got.First {
		t.Fatalf("a fail: %+v", got)
	}
	// Passed, four times at once: counted once.
	var wg sync.WaitGroup
	results := make([]lessonFinishJSON, 4)
	for i := range results {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			results[i] = finishLesson(t, c, "zero-01", 88)
		}(i)
	}
	wg.Wait()
	firsts := 0
	for _, r := range results {
		if r.First {
			firsts++
			if r.Added < 6 {
				t.Errorf("words added: %+v", r)
			}
		}
		if !r.Passed || r.Stars != 2 {
			t.Errorf("a pass: %+v", r)
		}
	}
	if firsts != 1 {
		t.Fatalf("%d first passes", firsts)
	}
	// A better try keeps the best.
	if got := finishLesson(t, c, "zero-01", 97); got.Stars != 3 || got.Best != 97 || got.First {
		t.Fatalf("a better try: %+v", got)
	}
	if got := finishLesson(t, c, "zero-01", 72); got.Stars != 3 || got.Best != 97 {
		t.Fatalf("a worse try: %+v", got)
	}

	p = expect[pathJSON](t, c.do("GET", "/api/path", "", nil), http.StatusOK)
	zero = stageOf(p, "zero")
	if !zero.Lessons[0].Done || zero.Lessons[0].Stars != 3 || zero.Lessons[1].Locked || p.Next.Lesson != "zero-02" || p.Done != 1 || p.DoneToday != 1 {
		t.Fatalf("after the first lesson: %+v %+v", zero.Lessons[:2], p.Next)
	}
	// The words are in the vocabulary, and the lesson counted toward today.
	vocab := expect[[]struct {
		Word string `json:"word"`
	}](t, c.do("GET", "/api/vocab", "", nil), http.StatusOK)
	if len(vocab) < 6 {
		t.Fatalf("vocabulary: %d words", len(vocab))
	}
	today := expect[struct {
		Points int `json:"points"`
		Path   *struct {
			Next      struct{ Lesson string } `json:"next"`
			DoneToday int                     `json:"doneToday"`
		} `json:"path"`
	}](t, c.do("GET", "/api/today", "", nil), http.StatusOK)
	if today.Points < 10 || today.Path == nil || today.Path.Next.Lesson != "zero-02" || today.Path.DoneToday != 1 {
		t.Fatalf("today: %+v", today)
	}
}

func TestAStageExamOpensTheNextAndCanTestOut(t *testing.T) {
	h := newHarness(t)
	c := h.login("exam@example.com")
	expect[pathJSON](t, c.json("PUT", "/api/path/start", map[string]any{"stage": "zero"}), http.StatusOK)

	exam := expect[struct {
		Stage   string `json:"stage"`
		Entries []struct {
			Word string `json:"word"`
		} `json:"entries"`
		Lines []struct{ En string } `json:"lines"`
		Next  string                `json:"next"`
	}](t, c.do("GET", "/api/path/exams/zero", "", nil), http.StatusOK)
	if exam.Stage != "zero" || len(exam.Entries) < 40 || len(exam.Lines) < 30 || exam.Next != "a1" {
		t.Fatalf("the exam: stage %s, %d words, %d lines, next %s", exam.Stage, len(exam.Entries), len(exam.Lines), exam.Next)
	}
	expectCode(t, c.do("GET", "/api/path/exams/a2", "", nil), http.StatusForbidden, "path.locked")

	type examFinish struct {
		Passed, First bool
		Best          int
		Next          string
	}
	if got := expect[examFinish](t, c.json("POST", "/api/path/exams/zero/finish", map[string]any{"score": 79}), http.StatusOK); got.Passed {
		t.Fatalf("79 passed: %+v", got)
	}
	// Two passes at once: counted once.
	var wg sync.WaitGroup
	got := make([]examFinish, 2)
	for i := range got {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			got[i] = expect[examFinish](t, c.json("POST", "/api/path/exams/zero/finish", map[string]any{"score": 85}), http.StatusOK)
		}(i)
	}
	wg.Wait()
	if !got[0].Passed || !got[1].Passed || got[0].First == got[1].First || got[0].Next != "a1" {
		t.Fatalf("passes: %+v", got)
	}

	p := expect[pathJSON](t, c.do("GET", "/api/path", "", nil), http.StatusOK)
	if stageOf(p, "zero").State != "done" || stageOf(p, "a1").State != "current" || stageOf(p, "a1").Lessons[0].Locked {
		t.Fatalf("after the exam: zero %s, a1 %+v", stageOf(p, "zero").State, stageOf(p, "a1"))
	}
	// Zero's lessons stay open to do.
	if stageOf(p, "zero").Lessons[5].Locked || p.Next.Lesson != "a1-01" || p.Level != "A1" {
		t.Fatalf("after the exam: %+v", p.Next)
	}

	// Testing out of A1 from Zero, by another learner: straight to A2.
	d := h.login("testout@example.com")
	expect[pathJSON](t, d.json("PUT", "/api/path/start", map[string]any{"stage": "zero"}), http.StatusOK)
	expect[examFinish](t, d.json("POST", "/api/path/exams/a1/finish", map[string]any{"score": 90}), http.StatusOK)
	p = expect[pathJSON](t, d.do("GET", "/api/path", "", nil), http.StatusOK)
	if stageOf(p, "a1").State != "done" || stageOf(p, "zero").State != "current" || stageOf(p, "a2").State != "open" {
		t.Fatalf("tested out: zero %s, a1 %s, a2 %s", stageOf(p, "zero").State, stageOf(p, "a1").State, stageOf(p, "a2").State)
	}

	// Starting at A1: Zero is skipped, its lessons all open.
	e := h.login("a1@example.com")
	p = expect[pathJSON](t, e.json("PUT", "/api/path/start", map[string]any{"stage": "a1"}), http.StatusOK)
	if stageOf(p, "zero").State != "skipped" || stageOf(p, "zero").Lessons[7].Locked || stageOf(p, "a1").State != "current" || p.Next.Lesson != "a1-01" {
		t.Fatalf("from A1: zero %+v, next %+v", stageOf(p, "zero"), p.Next)
	}

	expectStatus(t, h.anonymous().do("GET", "/api/path", "", nil), http.StatusUnauthorized)
}

// From A2 on, a lesson ends with its conversation played with the tutor: the
// tutor takes side A, is shown the lesson's lines and words, and the session
// is kept like any role-play. Zero and A1 lessons have none, and a lesson not
// reached cannot be played.
func TestALessonsConversationIsPlayedWithTheTutor(t *testing.T) {
	h := newHarness(t)
	learner := h.login("learner@example.com")
	expectStatus(t, learner.json("PUT", "/api/path/start", map[string]string{"stage": "a2"}), http.StatusOK)

	type talkJSON struct {
		Talk bool `json:"talk"`
	}
	// No tutor on the server: no conversation offered.
	if got := expect[talkJSON](t, learner.do("GET", "/api/path/lessons/a2-01", "", nil), http.StatusOK); got.Talk {
		t.Fatal("a conversation was offered with no tutor set up")
	}

	fake := withTutor(t, h, 0)
	if got := expect[talkJSON](t, learner.do("GET", "/api/path/lessons/a2-01", "", nil), http.StatusOK); !got.Talk {
		t.Fatal("an A2 lesson offers no conversation")
	}
	if got := expect[talkJSON](t, learner.do("GET", "/api/path/lessons/zero-01", "", nil), http.StatusOK); got.Talk {
		t.Fatal("a Zero lesson offers a conversation")
	}

	fake.answer = []string{`{"better": "", "why": "", "reply": "Hey! What did you do last weekend?"}`}
	started := expect[struct {
		roleplayJSON
		PathLesson *string `json:"pathLesson"`
	}](t, learner.json("POST", "/api/roleplays", map[string]string{"scenario": "lesson", "lessonId": "a2-01"}), http.StatusCreated)
	if started.Scenario != "lesson" || started.Title != "Last weekend" || started.OwnSide != "B" ||
		started.PathLesson == nil || *started.PathLesson != "a2-01" || len(started.Turns) != 1 {
		t.Fatalf("got %+v", started)
	}
	prompt := fake.last(t)[0].Content
	for _, want := range []string{"You play A. The learner plays B.", "A: What did you do last weekend?", "B: I cleaned my flat and walked in the park.", "laugh"} {
		if !strings.Contains(prompt, want) {
			t.Errorf("the prompt has no %q", want)
		}
	}

	// A turn goes on from the lesson's scene, read again.
	fake.answer = []string{`{"better": "", "why": "", "reply": "Nice! Did you relax?"}`}
	expectStatus(t, learner.json("POST", "/api/roleplays/"+started.ID+"/turns", map[string]string{"text": "I cleaned my room."}), http.StatusOK)
	if prompt := fake.last(t)[0].Content; !strings.Contains(prompt, "A: What did you do last weekend?") {
		t.Fatalf("the turn's prompt lost the lesson: %s", prompt)
	}

	expectCode(t, learner.json("POST", "/api/roleplays", map[string]string{"scenario": "lesson", "lessonId": "zero-01"}),
		http.StatusBadRequest, "roleplay.invalid")
	expectCode(t, learner.json("POST", "/api/roleplays", map[string]string{"scenario": "lesson", "lessonId": "a2-05"}),
		http.StatusForbidden, "path.locked")
	expectStatus(t, learner.json("POST", "/api/roleplays", map[string]string{"scenario": "lesson", "lessonId": "no-such"}),
		http.StatusNotFound)
}

// The placement test: a few words and lines of every stage to ask about, and
// the stage it recommends once taken. Taking it does not move the start.
func TestAPlacementTestRecommendsWhereToStart(t *testing.T) {
	h := newHarness(t)
	c := h.login("placed@example.com")

	type stageJSON struct {
		ID      string `json:"id"`
		Level   string `json:"level"`
		Entries []struct {
			Word      string `json:"word"`
			MeaningVi string `json:"meaningVi"`
		} `json:"entries"`
		Lines []struct {
			En string `json:"en"`
			Vi string `json:"vi"`
		} `json:"lines"`
	}
	got := expect[struct {
		Stages []stageJSON `json:"stages"`
		Pass   int         `json:"pass"`
	}](t, c.do("GET", "/api/path/placement", "", nil), http.StatusOK)
	if len(got.Stages) != 6 || got.Stages[0].ID != "zero" || got.Stages[5].ID != "hero" || got.Pass != 75 {
		t.Fatalf("got %+v", got)
	}
	for _, st := range got.Stages {
		if len(st.Entries) == 0 || len(st.Entries) > 8 || len(st.Lines) == 0 || len(st.Lines) > 4 {
			t.Fatalf("%s: %d words, %d lines", st.ID, len(st.Entries), len(st.Lines))
		}
		for _, e := range st.Entries {
			if e.MeaningVi == "" {
				t.Fatalf("%s: %q has no meaning", st.ID, e.Word)
			}
		}
	}

	placed := expect[struct {
		Recommended string `json:"recommended"`
	}](t, c.json("POST", "/api/path/placement", map[string]any{"scores": map[string]int{"zero": 100, "a1": 75, "a2": 50}}), http.StatusOK)
	if placed.Recommended != "a2" {
		t.Fatalf("recommended %q", placed.Recommended)
	}
	var n int
	if err := h.pool.QueryRow(context.Background(), `select count(*) from path_placements where recommended = 'a2'`).Scan(&n); err != nil || n != 1 {
		t.Fatalf("%d placements kept (%v)", n, err)
	}
	// The start is still the learner's to choose.
	if p := expect[pathJSON](t, c.do("GET", "/api/path", "", nil), http.StatusOK); p.Start != "" {
		t.Fatalf("the test set the start: %q", p.Start)
	}

	for _, bad := range []map[string]int{{"zero": 101}, {"zero": 100, "a2": 25}, {"nowhere": 25}} {
		expectCode(t, c.json("POST", "/api/path/placement", map[string]any{"scores": bad}), http.StatusBadRequest, "path.badScore")
	}
	anon := h.anonymous()
	expectStatus(t, anon.do("GET", "/api/path/placement", "", nil), http.StatusUnauthorized)
	expectStatus(t, anon.json("POST", "/api/path/placement", map[string]any{"scores": map[string]int{"zero": 0}}), http.StatusUnauthorized)
}

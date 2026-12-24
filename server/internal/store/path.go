package store

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shadowline/server/internal/db"
)

// The learning path, zero to hero: stages of lessons the learner walks in
// order, starting where they chose. A stage opens when the one before it is
// passed (its exam); a stage not yet open can be tested out of by passing its
// exam straight away.

var (
	// ErrPathLocked is a lesson or exam the learner has not reached.
	ErrPathLocked = errors.New("that part of the path is not open yet")
	// ErrBadScore is a score outside 0–100.
	ErrBadScore = errors.New("a score is 0 to 100")
)

// LessonPass is the score a lesson needs; ExamPass a stage exam's.
const (
	LessonPass = 70
	ExamPass   = 80
)

// LessonStars is a passing score's stars: 1 from LessonPass, 2 from 85, 3
// from 95.
func LessonStars(score int) int {
	switch {
	case score >= 95:
		return 3
	case score >= 85:
		return 2
	default:
		return 1
	}
}

// PathLessonView is a lesson as the map shows it.
type PathLessonView struct {
	ID     string      `json:"id"`
	Title  db.PathText `json:"title"`
	Topic  string      `json:"topic"`
	Done   bool        `json:"done"`
	Stars  int         `json:"stars"`
	Locked bool        `json:"locked"`
}

// PathExamView is a stage's exam as the map shows it.
type PathExamView struct {
	Open   bool `json:"open"`
	Best   int  `json:"best"`
	Passed bool `json:"passed"`
}

// PathStageView is a stage of the map.
type PathStageView struct {
	ID    string      `json:"id"`
	Level string      `json:"level"`
	Title db.PathText `json:"title"`
	About db.PathText `json:"about"`
	// State is done (its exam passed), skipped (before where the learner
	// started), current (the one being walked), open, or locked.
	State   string           `json:"state"`
	Lessons []PathLessonView `json:"lessons"`
	Exam    PathExamView     `json:"exam"`
}

// PathNext is what the learner does next: a lesson, or a stage's exam.
type PathNext struct {
	Kind   string      `json:"kind"`
	Stage  string      `json:"stage"`
	Lesson string      `json:"lesson,omitempty"`
	Title  db.PathText `json:"title"`
	Topic  string      `json:"topic,omitempty"`
	// Position counts lessons in the stage, from 1.
	Position int `json:"position,omitempty"`
}

// PathView is a learner's path.
type PathView struct {
	// Start is the stage the learner chose to start from; empty until chosen.
	Start  string          `json:"start"`
	Stages []PathStageView `json:"stages"`
	Next   *PathNext       `json:"next"`
	// Level is the level of the furthest stage reached.
	Level string `json:"level"`
	Done  int    `json:"done"`
	Total int    `json:"total"`
	// DoneToday counts lessons passed for the first time today.
	DoneToday int `json:"doneToday"`
}

// PathOf is a learner's path: every stage and lesson, what is open, and what
// comes next.
func (s *Store) PathOf(ctx context.Context, user uuid.UUID, now time.Time) (PathView, error) {
	return pathOf(ctx, s.pool, user, now)
}

func pathOf(ctx context.Context, q reader, user uuid.UUID, now time.Time) (PathView, error) {
	out := PathView{Stages: []PathStageView{}}
	if err := q.QueryRow(ctx, `select coalesce((select start_stage from path_learners where user_id = $1), '')`, user).Scan(&out.Start); err != nil {
		return out, err
	}

	rows, err := q.Query(ctx, `select id, level, title_vi, title_en, about_vi, about_en from path_stages order by position`)
	if err != nil {
		return out, err
	}
	for rows.Next() {
		var st PathStageView
		if err := rows.Scan(&st.ID, &st.Level, &st.Title.Vi, &st.Title.En, &st.About.Vi, &st.About.En); err != nil {
			rows.Close()
			return out, err
		}
		st.Lessons = []PathLessonView{}
		out.Stages = append(out.Stages, st)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return out, err
	}
	index := map[string]int{}
	for i, st := range out.Stages {
		index[st.ID] = i
	}

	_, start, _ := VietnamDay(now)
	rows, err = q.Query(ctx, `
		select l.stage_id, l.id, l.content->'title', coalesce(l.content->>'topic', ''),
		       d.stars, d.first_at
		from path_lessons l
		join path_stages s on s.id = l.stage_id
		left join path_done d on d.lesson_id = l.id and d.user_id = $1
		order by s.position, l.position`, user)
	if err != nil {
		return out, err
	}
	for rows.Next() {
		var stage string
		var l PathLessonView
		var title []byte
		var stars *int
		var first *time.Time
		if err := rows.Scan(&stage, &l.ID, &title, &l.Topic, &stars, &first); err != nil {
			rows.Close()
			return out, err
		}
		_ = json.Unmarshal(title, &l.Title)
		if stars != nil {
			l.Done, l.Stars = true, *stars
			out.Done++
			if first != nil && !first.Before(start) {
				out.DoneToday++
			}
		}
		out.Total++
		i := index[stage]
		out.Stages[i].Lessons = append(out.Stages[i].Lessons, l)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return out, err
	}

	rows, err = q.Query(ctx, `select stage_id, best_score, passed_at is not null from path_exams where user_id = $1`, user)
	if err != nil {
		return out, err
	}
	for rows.Next() {
		var stage string
		var e PathExamView
		if err := rows.Scan(&stage, &e.Best, &e.Passed); err != nil {
			rows.Close()
			return out, err
		}
		if i, ok := index[stage]; ok {
			out.Stages[i].Exam = e
		}
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return out, err
	}

	walk(&out)
	return out, nil
}

// walk works out what is open on the path, and what comes next.
func walk(p *PathView) {
	start := -1
	for i, st := range p.Stages {
		if st.ID == p.Start {
			start = i
		}
	}
	passed := func(i int) bool { return i >= 0 && i < len(p.Stages) && p.Stages[i].Exam.Passed }
	reached := func(i int) bool { return start >= 0 && (i <= start || passed(i) || passed(i-1)) }
	current := -1
	for i := range p.Stages {
		st := &p.Stages[i]
		switch {
		case passed(i):
			st.State = "done"
		case start >= 0 && i < start:
			st.State = "skipped"
		case reached(i) && current < 0:
			st.State, current = "current", i
		case reached(i):
			st.State = "open"
		default:
			st.State = "locked"
		}
		// A stage open, or the next one to test out of, has its exam open.
		st.Exam.Open = reached(i) || (start >= 0 && reached(i-1))
		free := st.State == "done" || st.State == "skipped"
		for j := range st.Lessons {
			l := &st.Lessons[j]
			l.Locked = !reached(i) || !(free || j == 0 || st.Lessons[j-1].Done)
		}
		if reached(i) {
			p.Level = st.Level
		}
	}
	if current < 0 {
		return
	}
	st := p.Stages[current]
	for j, l := range st.Lessons {
		if !l.Done {
			p.Next = &PathNext{Kind: "lesson", Stage: st.ID, Lesson: l.ID, Title: l.Title, Topic: l.Topic, Position: j + 1}
			return
		}
	}
	if len(st.Lessons) > 0 {
		p.Next = &PathNext{Kind: "exam", Stage: st.ID, Title: st.Title}
	}
}

// SetPathStart is where the learner chooses to start the path.
func (s *Store) SetPathStart(ctx context.Context, user uuid.UUID, stage string) (PathView, error) {
	tag, err := s.pool.Exec(ctx, `
		insert into path_learners (user_id, start_stage)
		select $1, id from path_stages where id = $2
		on conflict (user_id) do update set start_stage = excluded.start_stage, updated_at = now()`, user, stage)
	if err != nil {
		return PathView{}, err
	}
	if tag.RowsAffected() == 0 {
		return PathView{}, ErrNotFound
	}
	return s.PathOf(ctx, user, time.Now())
}

// PathLessonWord is a word a lesson teaches, as the learner sees it.
type PathLessonWord struct {
	WordbankEntry
	// Inline is a word given by the lesson itself, not the word bank.
	Inline bool `json:"inline"`
}

// PathLessonContent is a lesson to play.
type PathLessonContent struct {
	db.PathLesson
	Stage    string           `json:"stage"`
	Position int              `json:"position"`
	Count    int              `json:"count"`
	Entries  []PathLessonWord `json:"entries"`
	// Bank are grammar questions on what the lesson teaches.
	Bank  []PathBank `json:"bank"`
	Level string     `json:"level"`
	Done  bool       `json:"done"`
	Stars int        `json:"stars"`
	Best  int        `json:"best"`
	// Next is the lesson after this one in the stage; empty for the last.
	NextLesson string `json:"nextLesson"`
}

func findLesson(p PathView, id string) (PathStageView, int, bool) {
	for _, st := range p.Stages {
		for j, l := range st.Lessons {
			if l.ID == id {
				return st, j, true
			}
		}
	}
	return PathStageView{}, 0, false
}

// LessonOf is a lesson to play, with its words from the word bank; a lesson
// the learner has not reached is refused.
func (s *Store) LessonOf(ctx context.Context, user uuid.UUID, id string, now time.Time) (PathLessonContent, error) {
	var out PathLessonContent
	p, err := s.PathOf(ctx, user, now)
	if err != nil {
		return out, err
	}
	st, j, ok := findLesson(p, id)
	if !ok {
		return out, ErrNotFound
	}
	if st.Lessons[j].Locked {
		return out, ErrPathLocked
	}
	var raw []byte
	if err := s.pool.QueryRow(ctx, `select content from path_lessons where id = $1`, id).Scan(&raw); err != nil {
		return out, err
	}
	if err := json.Unmarshal(raw, &out.PathLesson); err != nil {
		return out, err
	}
	out.Stage, out.Position, out.Count = st.ID, j+1, len(st.Lessons)
	out.Done, out.Stars = st.Lessons[j].Done, st.Lessons[j].Stars
	if j+1 < len(st.Lessons) {
		out.NextLesson = st.Lessons[j+1].ID
	}
	_ = s.pool.QueryRow(ctx, `select coalesce((select best_score from path_done where user_id = $1 and lesson_id = $2), 0)`,
		user, id).Scan(&out.Best)
	out.Level = st.Level
	if out.Entries, err = s.lessonEntries(ctx, out.Words); err != nil {
		return out, err
	}
	out.Bank, err = s.BankPick(ctx, BankPickQuery{Level: BankLevel(st.Level), Tags: out.Tags, N: lessonBank})
	return out, err
}

// lessonEntries are a lesson's words: from the word bank (IPA, audio of the
// example), or as the lesson gives them.
func (s *Store) lessonEntries(ctx context.Context, words []db.PathWord) ([]PathLessonWord, error) {
	var bank []string
	for _, w := range words {
		if !w.Inline() {
			bank = append(bank, strings.ToLower(w.Word))
		}
	}
	found := map[string]WordbankEntry{}
	if len(bank) > 0 {
		rows, err := s.pool.Query(ctx, `
			select w.word, w.pos, w.level, w.topic, w.rank, w.meaning_vi, w.example, w.example_vi, coalesce(g.ipa, ''), a.clip_id
			from wordbank w left join glosses g on g.word = w.word
			left join wordbank_audio a on a.word = w.word and a.example_hash = md5(w.example)
			where w.word = any($1)`, bank)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var e WordbankEntry
			if err := rows.Scan(&e.Word, &e.POS, &e.Level, &e.Topic, &e.Rank, &e.MeaningVi, &e.Example, &e.ExampleVi, &e.IPA, &e.ClipID); err != nil {
				rows.Close()
				return nil, err
			}
			found[e.Word] = e
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}
	out := make([]PathLessonWord, 0, len(words))
	for _, w := range words {
		if w.Inline() {
			var ipa string
			_ = s.pool.QueryRow(ctx, `select coalesce((select ipa from glosses where word = $1), '')`, strings.ToLower(w.Word)).Scan(&ipa)
			out = append(out, PathLessonWord{Inline: true, WordbankEntry: WordbankEntry{
				Word: w.Word, MeaningVi: w.MeaningVi, Example: w.Example, ExampleVi: w.ExampleVi, IPA: ipa,
			}})
			continue
		}
		if e, ok := found[strings.ToLower(w.Word)]; ok {
			out = append(out, PathLessonWord{WordbankEntry: e})
		}
	}
	return out, nil
}

// LessonFinish is what passing (or trying) a lesson did.
type LessonFinish struct {
	Passed bool `json:"passed"`
	Stars  int  `json:"stars"`
	Best   int  `json:"best"`
	// First is the first pass of this lesson: the one that earns points.
	First bool `json:"first"`
	Added int  `json:"added"`
}

// FinishLesson records a lesson played to the end with a score. A pass keeps
// the best score and stars, and on the first pass puts the lesson's words in
// the learner's vocabulary, due tomorrow.
func (s *Store) FinishLesson(ctx context.Context, user uuid.UUID, id string, score int, wrong []WrongAnswer, now time.Time) (LessonFinish, error) {
	var out LessonFinish
	if score < 0 || score > 100 {
		return out, ErrBadScore
	}
	content, err := s.LessonOf(ctx, user, id, now)
	if err != nil {
		return out, err
	}
	// The questions missed go to the review, passed or not.
	lines := make([]PathLineLike, 0, len(content.Dialogue.Lines))
	for _, l := range content.Dialogue.Lines {
		lines = append(lines, PathLineLike{En: l.En, Vi: l.Vi})
	}
	missed := lessonMistakes(wrong, content.Entries, lines, FromPath)
	fromBank, err := s.bankMistakes(ctx, wrong, BankLevel(content.Level), FromPath)
	if err != nil {
		return out, err
	}
	missed = append(missed, fromBank...)
	if score < LessonPass {
		out.Best = content.Best
		return out, s.RecordMistakes(ctx, user, missed, now)
	}
	out.Passed, out.Stars = true, LessonStars(score)
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		if err := recordMistakes(ctx, tx, user, missed, now); err != nil {
			return err
		}
		var inserted bool
		if err := tx.QueryRow(ctx, `
			insert into path_done (user_id, lesson_id, stars, best_score, first_at, last_at)
			values ($1, $2, $3, $4, $5, $5)
			on conflict (user_id, lesson_id) do update set
			  stars = greatest(path_done.stars, excluded.stars),
			  best_score = greatest(path_done.best_score, excluded.best_score),
			  last_at = excluded.last_at
			returning (xmax = 0), stars, best_score`, user, id, out.Stars, score, now).Scan(&inserted, &out.Stars, &out.Best); err != nil {
			return err
		}
		out.First = inserted
		if !inserted {
			return nil
		}
		for _, w := range content.Entries {
			next := Recalled(0, now)
			tag, err := tx.Exec(ctx, `
				insert into vocab_words (user_id, word, ipa, meaning, status, interval_days, due_at, source)
				values ($1, $2, $3, $4, 'new', $5, $6, 'wordbank')
				on conflict (user_id, word) do nothing`,
				user, strings.ToLower(w.Word), w.IPA, w.MeaningVi, next.IntervalDays, next.DueAt)
			if err != nil {
				return err
			}
			out.Added += int(tag.RowsAffected())
		}
		return nil
	})
	return out, err
}

// PathExamContent is a stage's exam: what its questions are made from.
type PathExamContent struct {
	Stage   string           `json:"stage"`
	Title   db.PathText      `json:"title"`
	Entries []PathLessonWord `json:"entries"`
	Lines   []db.PathLine    `json:"lines"`
	// Bank are grammar questions on what the stage's lessons teach.
	Bank   []PathBank `json:"bank"`
	Level  string     `json:"level"`
	Best   int        `json:"best"`
	Passed bool       `json:"passed"`
	// Next is the stage a pass opens; empty after the last.
	Next string `json:"next"`
}

// ExamOf is a stage's exam, made from all of its lessons; refused until the
// stage, or the one before it, is open.
func (s *Store) ExamOf(ctx context.Context, user uuid.UUID, stage string, now time.Time) (PathExamContent, error) {
	var out PathExamContent
	p, err := s.PathOf(ctx, user, now)
	if err != nil {
		return out, err
	}
	at := -1
	for i, st := range p.Stages {
		if st.ID == stage {
			at = i
		}
	}
	if at < 0 {
		return out, ErrNotFound
	}
	st := p.Stages[at]
	if !st.Exam.Open || len(st.Lessons) == 0 {
		return out, ErrPathLocked
	}
	out.Stage, out.Title, out.Best, out.Passed = st.ID, st.Title, st.Exam.Best, st.Exam.Passed
	if at+1 < len(p.Stages) {
		out.Next = p.Stages[at+1].ID
	}
	out.Level = st.Level
	var tags []string
	if out.Entries, out.Lines, tags, err = s.stageMaterial(ctx, stage); err != nil {
		return out, err
	}
	out.Bank, err = s.BankPick(ctx, BankPickQuery{Level: BankLevel(st.Level), Tags: tags, N: examBank})
	return out, err
}

// stageMaterial is every word (from the word bank, or the lesson's own),
// every dialogue line and every bank tag of a stage's lessons, in order.
func (s *Store) stageMaterial(ctx context.Context, stage string) ([]PathLessonWord, []db.PathLine, []string, error) {
	rows, err := s.pool.Query(ctx, `select content from path_lessons where stage_id = $1 order by position`, stage)
	if err != nil {
		return nil, nil, nil, err
	}
	var words []db.PathWord
	var lines []db.PathLine
	var tags []string
	for rows.Next() {
		var raw []byte
		if err := rows.Scan(&raw); err != nil {
			rows.Close()
			return nil, nil, nil, err
		}
		var l db.PathLesson
		if err := json.Unmarshal(raw, &l); err != nil {
			rows.Close()
			return nil, nil, nil, err
		}
		words = append(words, l.Words...)
		lines = append(lines, l.Dialogue.Lines...)
		tags = append(tags, l.Tags...)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, nil, nil, err
	}
	entries, err := s.lessonEntries(ctx, words)
	return entries, lines, tags, err
}

// ExamFinish is what an exam did.
type ExamFinish struct {
	Passed bool `json:"passed"`
	Best   int  `json:"best"`
	// First is the first pass: the one that earns points and opens the next
	// stage.
	First bool   `json:"first"`
	Next  string `json:"next"`
}

// FinishExam records a stage exam taken; ExamPass or more passes it, which
// opens the stage after.
func (s *Store) FinishExam(ctx context.Context, user uuid.UUID, stage string, score int, wrong []WrongAnswer, now time.Time) (ExamFinish, error) {
	var out ExamFinish
	if score < 0 || score > 100 {
		return out, ErrBadScore
	}
	exam, err := s.ExamOf(ctx, user, stage, now)
	if err != nil {
		return out, err
	}
	out.Next = exam.Next
	pass := score >= ExamPass
	lines := make([]PathLineLike, 0, len(exam.Lines))
	for _, l := range exam.Lines {
		lines = append(lines, PathLineLike{En: l.En, Vi: l.Vi})
	}
	missed := lessonMistakes(wrong, exam.Entries, lines, FromExam)
	fromBank, err := s.bankMistakes(ctx, wrong, BankLevel(exam.Level), FromExam)
	if err != nil {
		return out, err
	}
	missed = append(missed, fromBank...)
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		if err := recordMistakes(ctx, tx, user, missed, now); err != nil {
			return err
		}
		// One exam result at a time per learner and stage, so a first pass is
		// counted once.
		if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtext('shadowline.path.exam.' || $1::text || $2::text))`,
			user, stage); err != nil {
			return err
		}
		var before *time.Time
		if err := tx.QueryRow(ctx, `select (select passed_at from path_exams where user_id = $1 and stage_id = $2)`,
			user, stage).Scan(&before); err != nil {
			return err
		}
		var passedAt *time.Time
		if pass {
			passedAt = &now
		}
		out.First = pass && before == nil
		return tx.QueryRow(ctx, `
			insert into path_exams (user_id, stage_id, best_score, attempts, passed_at) values ($1, $2, $3, 1, $4)
			on conflict (user_id, stage_id) do update set
			  best_score = greatest(path_exams.best_score, excluded.best_score),
			  attempts = path_exams.attempts + 1,
			  passed_at = coalesce(path_exams.passed_at, excluded.passed_at)
			returning best_score, passed_at is not null`, user, stage, score, passedAt).Scan(&out.Best, &out.Passed)
	})
	return out, err
}

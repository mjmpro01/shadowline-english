// Package toeicplan decides what a learner preparing for the TOEIC should do
// on a day. It knows nothing of the database: a day is worked out from what is
// given, and is always the same for the same.
package toeicplan

import "slices"

// Kinds of task.
const (
	Mistakes     = "mistakes"     // Ôn lỗi sai
	Part         = "part"         // a set of one Listening and Reading part
	Words        = "words"        // a set of a topic's words
	Speaking     = "speaking"     // one speaking task
	Writing      = "writing"      // one piece of writing
	Test         = "test"         // a Listening and Reading test
	MockSpeaking = "mockSpeaking" // a whole speaking test
	MockWriting  = "mockWriting"  // a whole writing test
)

// Minutes a learner can choose to study a day, and what it is until they do.
var Minutes = []int{15, 30, 60}

const DefaultMinutes = 30

const (
	miniTestMinutes = 30
	fullTestMinutes = 120
	// testEvery is the days from one Listening and Reading test to the next,
	// and lastTestEvery the same in the last fortnight.
	testEvery     = 7
	lastTestEvery = 5
	lastDays      = 14
	// mockEvery is the days from one speaking or writing mock to the next.
	mockEvery = 14
	// fullFrom is how many days before the exam the tests become full ones.
	fullFrom = 28
	// restDays before the exam have no test in them.
	restDays = 2
)

// Task is one thing to do.
type Task struct {
	Kind string `json:"kind"`
	// Part is 1 to 7, Topic a topic of the word list, and Test a test's id.
	Part  int    `json:"part,omitempty"`
	Topic string `json:"topic,omitempty"`
	Test  string `json:"test,omitempty"`
	// Full is a test of 200 questions.
	Full    bool `json:"full,omitempty"`
	Minutes int  `json:"minutes"`
	// Need is how many make it done: a set's items, or 1.
	Need int `json:"need"`
}

// Same is whether two tasks are the same thing to do.
func (t Task) Same(o Task) bool { return t.Kind == o.Kind && t.Part == o.Part }

// PartRecord is a part and how it has gone.
type PartRecord struct {
	Part int
	// Need is how many items a set of it has.
	Need    int
	Got, Of int
}

// Input is what a day is worked out from.
type Input struct {
	// Day counts the days, so that one follows another.
	Day     int
	Minutes int
	// DaysLeft is the days until the exam: nil for no date, or one gone by.
	DaysLeft *int
	// What the learner is preparing for.
	ListeningReading, Speaking, Writing bool
	// Mocks is whether speaking and writing tests can be marked.
	Mocks bool
	Parts []PartRecord
	// Topic is the next topic with words to learn, "" for none.
	Topic string
	// MistakesDue is whether Ôn lỗi sai has anything today.
	MistakesDue bool
	// The days since the last test of each sort; nil for never.
	SinceTest, SinceSpeaking, SinceWriting *int
	// TestYesterday is whether yesterday had a test in it, taken or not: one
	// put off is not asked for two days running.
	TestYesterday bool
	// The next tests to take, "" for none.
	Mini, Full string
}

// ratio is how well a part goes; one never tried is taken to go half well.
func (p PartRecord) ratio() float64 {
	if p.Of == 0 {
		return 0.5
	}
	return float64(p.Got) / float64(p.Of)
}

func due(since *int, every int) bool { return since == nil || *since >= every }

// test is the test the day is for, if it is for one.
func (in Input) test() (Task, bool) {
	if in.TestYesterday || (in.DaysLeft != nil && *in.DaysLeft <= restDays) {
		return Task{}, false
	}
	every := testEvery
	if in.DaysLeft != nil && *in.DaysLeft <= lastDays {
		every = lastTestEvery
	}
	if in.ListeningReading && due(in.SinceTest, every) {
		// The first is a mini test, to see where the learner stands.
		if in.Full != "" && in.SinceTest != nil && in.DaysLeft != nil && *in.DaysLeft <= fullFrom {
			return Task{Kind: Test, Test: in.Full, Full: true, Minutes: fullTestMinutes, Need: 1}, true
		}
		if in.Mini != "" {
			return Task{Kind: Test, Test: in.Mini, Minutes: miniTestMinutes, Need: 1}, true
		}
	}
	if in.Mocks && in.Speaking && due(in.SinceSpeaking, mockEvery) {
		return Task{Kind: MockSpeaking, Minutes: 20, Need: 1}, true
	}
	if in.Mocks && in.Writing && due(in.SinceWriting, mockEvery) {
		return Task{Kind: MockWriting, Minutes: 60, Need: 1}, true
	}
	return Task{}, false
}

// practice is what to practise, the most useful first: the weakest parts,
// taking turns so that no two days are the same, with words, speaking and
// writing between them.
func (in Input) practice() []Task {
	var out []Task
	productive := func(day int) {
		switch {
		case in.Speaking && (!in.Writing || day%2 == 0):
			out = append(out, Task{Kind: Speaking, Minutes: 10, Need: 1})
		case in.Writing:
			out = append(out, Task{Kind: Writing, Minutes: 20, Need: 1})
		}
	}
	words := func() {
		if in.Topic != "" {
			out = append(out, Task{Kind: Words, Topic: in.Topic, Minutes: 10, Need: 1})
		}
	}
	if !in.ListeningReading {
		productive(in.Day)
		words()
		if in.Speaking && in.Writing {
			productive(in.Day + 1)
		}
		return out
	}

	parts := slices.DeleteFunc(slices.Clone(in.Parts), func(p PartRecord) bool { return p.Need == 0 })
	slices.SortStableFunc(parts, func(a, b PartRecord) int {
		switch d := a.ratio() - b.ratio(); {
		case d < 0:
			return -1
		case d > 0:
			return 1
		}
		return a.Part - b.Part
	})
	take := func(i int) int {
		p := parts[i]
		parts = slices.Delete(parts, i, i+1)
		out = append(out, Task{Kind: Part, Part: p.Part, Minutes: 10, Need: p.Need})
		return p.Part
	}
	first := 0
	if len(parts) > 0 {
		first = take(in.Day % min(3, len(parts)))
	}
	// One target of the exam or the other, day about, where there are both.
	if (in.Speaking && in.Writing) || in.Day%2 == 0 {
		productive(in.Day)
	}
	words()
	// Then a part of the other half: a day has listening and reading in it.
	if i := slices.IndexFunc(parts, func(p PartRecord) bool { return (p.Part <= 4) != (first <= 4) }); i >= 0 && first > 0 {
		take(i)
	}
	for len(parts) > 0 {
		take(0)
	}
	return out
}

// Day is what to do on a day. Keep is what must stay in it: tasks done already
// when a day is planned again.
func Day(in Input, keep []Task) []Task {
	out := slices.Clone(keep)
	if out == nil {
		out = []Task{}
	}
	if in.DaysLeft != nil && *in.DaysLeft == 0 {
		return out
	}
	spent := 0
	for _, t := range out {
		if t.Kind != Mistakes {
			spent += t.Minutes
		}
	}
	has := func(t Task) bool { return slices.ContainsFunc(out, t.Same) }
	fits := func(t Task) bool { return !has(t) && (spent == 0 || spent+t.Minutes <= in.Minutes) }
	add := func(t Task) {
		out = append(out, t)
		spent += t.Minutes
	}

	// A test is worth a longer day than the others.
	if t, ok := in.test(); ok && fits(t) {
		add(t)
	}
	if m := (Task{Kind: Mistakes, Minutes: 5, Need: 1}); in.MistakesDue && !has(m) {
		out = append(out, m)
	}
	practice := in.practice()
	if has(Task{Kind: MockSpeaking}) || has(Task{Kind: MockWriting}) {
		// A whole test is speaking or writing enough for a day.
		practice = slices.DeleteFunc(practice, func(t Task) bool { return t.Kind == Speaking || t.Kind == Writing })
	}
	if in.DaysLeft != nil && *in.DaysLeft == 1 {
		// The day before the exam is for a light look back.
		practice = slices.DeleteFunc(practice, func(t Task) bool { return t.Kind != Words })
	}
	if in.Minutes < DefaultMinutes && len(practice) > 0 {
		// A short day has room for one of them, so they take turns.
		n := in.Day % min(3, len(practice))
		practice = append(practice[n:], practice[:n]...)
	}
	for _, t := range practice {
		if fits(t) {
			add(t)
		}
	}
	return out
}

// Ahead is the n days after a day whose tasks are known, if every test is
// taken when it is asked for. It says only what sort of day each will be: the
// real one is worked out when it comes.
func Ahead(in Input, today []Task, n int) [][]Task {
	in.MistakesDue = false
	out := [][]Task{}
	for range n {
		in = in.next(today)
		if in.DaysLeft != nil && *in.DaysLeft < 0 {
			break
		}
		today = Day(in, nil)
		out = append(out, today)
	}
	return out
}

// next is the day after one with these tasks in it.
func (in Input) next(tasks []Task) Input {
	in.Day++
	if in.DaysLeft != nil {
		left := *in.DaysLeft - 1
		in.DaysLeft = &left
	}
	in.TestYesterday = false
	for _, since := range []struct {
		kind string
		days **int
	}{{Test, &in.SinceTest}, {MockSpeaking, &in.SinceSpeaking}, {MockWriting, &in.SinceWriting}} {
		if slices.ContainsFunc(tasks, func(t Task) bool { return t.Kind == since.kind }) {
			one := 1
			*since.days = &one
			in.TestYesterday = true
		} else if *since.days != nil {
			more := **since.days + 1
			*since.days = &more
		}
	}
	return in
}

// IsTest is whether a task is a whole test.
func (t Task) IsTest() bool {
	return t.Kind == Test || t.Kind == MockSpeaking || t.Kind == MockWriting
}

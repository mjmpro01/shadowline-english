package toeicplan

import (
	"fmt"
	"slices"
	"strings"
	"testing"
)

func ago(n int) *int { return &n }

func input() Input {
	in := Input{Minutes: 30, ListeningReading: true, Mocks: true, Topic: "office", SinceTest: ago(1), SinceSpeaking: ago(1),
		SinceWriting: ago(1), Mini: "mini", Full: "full"}
	for part := 1; part <= 7; part++ {
		in.Parts = append(in.Parts, PartRecord{Part: part, Need: 3, Got: part, Of: 10})
	}
	return in
}

func said(tasks []Task) string {
	out := []string{}
	for _, t := range tasks {
		s := t.Kind
		if t.Part > 0 {
			s = fmt.Sprint("p", t.Part)
		}
		if t.Full {
			s += " full"
		}
		out = append(out, s)
	}
	return strings.Join(out, ", ")
}

func TestADayStartsWithTheWeakestAndFillsItsMinutes(t *testing.T) {
	for _, c := range []struct {
		name   string
		change func(*Input)
		want   string
	}{
		{"weakest, words, the other half", func(in *Input) {}, "p1, words, p5"},
		{"the next day another part", func(in *Input) { in.Day = 1 }, "p2, words, p5"},
		{"mistakes come first", func(in *Input) { in.MistakesDue = true }, "mistakes, p1, words, p5"},
		{"an hour", func(in *Input) { in.Minutes = 60 }, "p1, words, p5, p2, p3, p4"},
		{"a short day", func(in *Input) { in.Minutes = 15 }, "p1"},
		{"the short day after it", func(in *Input) { in.Minutes = 15; in.Day = 1 }, "words"},
		{"speaking too", func(in *Input) { in.Speaking = true }, "p1, speaking, words"},
		{"speaking and writing, day about", func(in *Input) { in.Speaking, in.Writing, in.Day = true, true, 1 }, "p2, writing"},
		{"speaking and writing alone", func(in *Input) {
			in.ListeningReading, in.Speaking, in.Writing = false, true, true
		}, "speaking, words"},
		{"writing alone on a short day", func(in *Input) {
			in.ListeningReading, in.Writing, in.Minutes, in.Topic = false, true, 15, ""
		}, "writing"},
		{"every word learnt", func(in *Input) { in.Topic = "" }, "p1, p5, p2"},

		{"never tested", func(in *Input) { in.SinceTest = nil }, "test"},
		{"never tested, near the exam: still a mini one", func(in *Input) { in.SinceTest, in.DaysLeft = nil, ago(20) }, "test"},
		{"a week since the last", func(in *Input) { in.SinceTest, in.MistakesDue = ago(7), true }, "test, mistakes"},
		{"a week since, with an hour", func(in *Input) { in.SinceTest, in.Minutes = ago(7), 60 }, "test, p1, words, p5"},
		{"near the exam", func(in *Input) { in.SinceTest, in.DaysLeft = ago(7), ago(28) }, "test full"},
		{"five days are not a week", func(in *Input) { in.SinceTest, in.DaysLeft = ago(5), ago(28) }, "p1, words, p5"},
		{"but enough in the last fortnight", func(in *Input) { in.SinceTest, in.DaysLeft = ago(5), ago(14) }, "test full"},
		{"put off yesterday", func(in *Input) { in.SinceTest, in.TestYesterday = nil, true }, "p1, words, p5"},
		{"a mock", func(in *Input) { in.Speaking, in.SinceSpeaking = true, nil }, "mockSpeaking, p1"},
		{"a mock is speaking enough", func(in *Input) { in.Speaking, in.SinceSpeaking, in.Minutes = true, nil, 60 }, "mockSpeaking, p1, words, p5, p2"},
		{"no one to mark a mock", func(in *Input) { in.Speaking, in.SinceSpeaking, in.Mocks = true, nil, false }, "p1, speaking, words"},

		{"two days before", func(in *Input) { in.SinceTest, in.DaysLeft = ago(30), ago(2) }, "p1, words, p5"},
		{"the day before", func(in *Input) { in.DaysLeft, in.MistakesDue = ago(1), true }, "mistakes, words"},
		{"the day itself", func(in *Input) { in.DaysLeft, in.MistakesDue = ago(0), true }, ""},
	} {
		in := input()
		c.change(&in)
		if got := said(Day(in, nil)); got != c.want {
			t.Errorf("%s: %q, want %q", c.name, got, c.want)
		}
	}
}

func TestADayPlannedAgainKeepsWhatIsDone(t *testing.T) {
	in := input()
	keep := []Task{{Kind: Words, Topic: "travel", Minutes: 10, Need: 1}, {Kind: Part, Part: 7, Minutes: 10, Need: 3}}
	got := Day(in, keep)
	if said(got) != "words, p7, p1" || got[0].Topic != "travel" {
		t.Fatalf("%+v", got)
	}
}

func TestTheDaysAheadHaveATestAWeekAndEndAtTheExam(t *testing.T) {
	in := input()
	in.SinceTest, in.DaysLeft = nil, ago(40)
	today := Day(in, nil)
	days := append([][]Task{today}, Ahead(in, today, 60)...)
	if len(days) != 41 {
		t.Fatalf("%d days", len(days))
	}
	tests := []int{}
	for i, day := range days {
		if slices.ContainsFunc(day, Task.IsTest) {
			tests = append(tests, i)
		}
		minutes := 0
		for _, task := range day {
			minutes += task.Minutes
			if task.Full && 40-i > fullFrom {
				t.Errorf("a full test %d days before", 40-i)
			}
		}
		if minutes > in.Minutes && !day[0].IsTest() {
			t.Errorf("day %d is %d minutes", i, minutes)
		}
		if (minutes == 0) != (i == 40) {
			t.Errorf("day %d: %s", i, said(day))
		}
	}
	if fmt.Sprint(tests) != "[0 7 14 21 26 31 36]" {
		t.Errorf("tests on %v", tests)
	}
	if *in.DaysLeft != 40 || in.SinceTest != nil {
		t.Error("looking ahead changed today")
	}
	if len(in.Parts) != 7 || in.Parts[0].Part != 1 {
		t.Errorf("the parts were changed: %+v", in.Parts)
	}
}

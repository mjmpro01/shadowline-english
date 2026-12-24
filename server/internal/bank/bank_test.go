package bank_test

import (
	"os"
	"strings"
	"testing"

	"github.com/shadowline/server/internal/bank"
)

func load(t *testing.T, level string) bank.File {
	t.Helper()
	raw, err := os.ReadFile("../db/data/bank/" + strings.ToLower(level) + ".json")
	if err != nil {
		t.Fatal(err)
	}
	f, err := bank.Parse(raw)
	if err != nil {
		t.Fatalf("%s: %v", level, err)
	}
	return f
}

// Every level's file loads, and holds what its three tests need and more.
func TestTheBankHoldsFourLevelsOfThreeTests(t *testing.T) {
	for _, level := range bank.Levels {
		f := load(t, level)
		if f.Level != level || len(f.Tests) != 3 {
			t.Fatalf("%s: level %q, %d tests", level, f.Level, len(f.Tests))
		}
		count := map[string]int{}
		for _, it := range f.Items {
			count[it.Type]++
		}
		if count[bank.TypeGV] < 80 || count[bank.TypeReading] < 6 || count[bank.TypeListening] < 6 || count[bank.TypeSpeaking] < 16 {
			t.Fatalf("%s: %v", level, count)
		}
	}
}

func TestABrokenFileIsRefused(t *testing.T) {
	raw, _ := os.ReadFile("../db/data/bank/a1.json")
	for name, edit := range map[string][2]string{
		"answer out of range": {`"answer": 0`, `"answer": 9`},
		"unknown level":       {`"level": "A1"`, `"level": "C2"`},
		"two gaps":            {`"stem": "`, `"stem": "___ `},
	} {
		broken := strings.Replace(string(raw), edit[0], edit[1], 1)
		if _, err := bank.Parse([]byte(broken)); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
}

func TestATestIsMarkedBySectionSpeakingOnlyWhenHeard(t *testing.T) {
	f := load(t, "A1")
	items := map[string]bank.Item{}
	for _, it := range f.Items {
		items[it.ID] = it
	}
	test := f.Tests[0]
	all := bank.Sheet{Answers: map[string]int{}, Spoken: map[string]bank.Spoken{}}
	for _, id := range test.GV {
		all.Answers[id] = items[id].Answer
	}
	for _, id := range []string{test.Reading, test.Listening} {
		for _, q := range items[id].Questions {
			all.Answers[q.ID] = q.Answer
		}
	}
	// Everything right, nothing said aloud: speaking is left out, not zero.
	m := bank.Mark(test, items, all)
	if m.Total != 100 || len(m.Wrong) != 0 || m.Sections[3].Counted {
		t.Fatalf("all right: %+v", m)
	}

	// Two grammar items wrong, half the reading, speaking heard 3 of 4 words.
	all.Answers[test.GV[0]] = (items[test.GV[0]].Answer + 1) % 4
	delete(all.Answers, test.GV[1])
	for _, q := range items[test.Reading].Questions[:3] {
		all.Answers[q.ID] = (q.Answer + 1) % len(q.Options)
	}
	all.Spoken[test.Speaking[0]] = bank.Spoken{Heard: 3, Total: 4}
	m = bank.Mark(test, items, all)
	got := []int{m.Sections[0].Percent, m.Sections[1].Percent, m.Sections[2].Percent, m.Sections[3].Percent}
	if got[0] != 90 || got[1] != 40 || got[2] != 100 || got[3] != 75 || m.Total != 76 {
		t.Fatalf("sections %v, total %d", got, m.Total)
	}
	if len(m.Wrong) != 2 || m.Wrong[0] != test.GV[0] || m.Tags[items[test.GV[0]].Tag] == 0 {
		t.Fatalf("wrong: %v %v", m.Wrong, m.Tags)
	}

	// The browser cannot claim more than it heard.
	all.Spoken[test.Speaking[0]] = bank.Spoken{Heard: 50, Total: 4}
	if m := bank.Mark(test, items, all); m.Sections[3].Percent != 100 {
		t.Fatalf("over-claimed: %+v", m.Sections[3])
	}
}

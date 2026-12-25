package bank_test

import (
	"os"
	"strings"
	"testing"

	"github.com/shadowline/server/internal/bank"
)

func toeic(t *testing.T) (bank.File, map[string]bank.Item) {
	t.Helper()
	f := load(t, bank.TOEIC)
	items := map[string]bank.Item{}
	for _, it := range f.Items {
		items[it.ID] = it
	}
	return f, items
}

// The TOEIC file holds twelve mini tests of 50 questions, 25 to listen to and 25
// to read, in the real test's seven parts.
func TestTheTOEICFileHoldsTwelveMiniTestsOfFifty(t *testing.T) {
	f, items := toeic(t)
	if len(f.Tests) != 12 {
		t.Fatalf("%d tests", len(f.Tests))
	}
	for _, test := range f.Tests {
		listen, read := 0, 0
		for _, q := range bank.AskedIn(test, items) {
			if bank.ToeicParts[q.Part-1].Listening {
				listen++
			} else {
				read++
			}
		}
		if listen != 25 || read != 25 || test.Minutes != 30 {
			t.Fatalf("%s: %d to listen to, %d to read, %d minutes", test.ID, listen, read, test.Minutes)
		}
	}
	for _, it := range f.Items {
		if (it.Type == bank.TypeP1 || it.Type == bank.TypeP2) && !strings.HasPrefix(it.Lines[len(it.Lines)-1].Text, string(rune('A'+len(it.Options)-1))+". ") {
			t.Fatalf("%s: the options are read with their letters: %v", it.ID, it.Lines)
		}
	}
}

// A file that breaks a part's rules is refused.
func TestABrokenTOEICFileIsRefused(t *testing.T) {
	raw, err := os.ReadFile("../db/data/bank/toeic.json")
	if err != nil {
		t.Fatal(err)
	}
	for name, broken := range map[string]string{
		"a part 1 item in part 2": strings.Replace(string(raw), `"part": 1,`, `"part": 2,`, 1),
		"a gap missing":           strings.Replace(string(raw), "[4]", "", 1),
	} {
		if _, err := bank.Parse([]byte(broken)); err == nil {
			t.Fatalf("%s: accepted", name)
		}
	}
}

// The estimated score runs from 5 to 495 a half and never goes down as more
// answers are right.
func TestTheTOEICScaleRunsFrom5To495(t *testing.T) {
	for _, listening := range []bool{true, false} {
		if bank.ToeicScaled(0, 25, listening) != 5 || bank.ToeicScaled(25, 25, listening) != 495 {
			t.Fatalf("ends: %d %d", bank.ToeicScaled(0, 25, listening), bank.ToeicScaled(25, 25, listening))
		}
		for r := 1; r <= 25; r++ {
			if bank.ToeicScaled(r, 25, listening) <= bank.ToeicScaled(r-1, 25, listening) {
				t.Fatalf("%d right scores no more than %d", r, r-1)
			}
		}
	}
}

// Marking a mini test: every answer right is 990; part 5 sentences left go
// to Ôn lỗi sai, other parts' do not.
func TestMarkingATOEICMiniTest(t *testing.T) {
	f, items := toeic(t)
	test := f.Tests[0]
	all := map[string]int{}
	for _, q := range bank.AskedIn(test, items) {
		all[q.ID] = q.Answer
	}
	m := bank.Mark(test, items, bank.Sheet{Answers: all})
	if m.Total != 990 || m.Score == nil || m.Score.ListeningRight != 25 || len(m.Wrong) != 0 || len(m.Sections) != 7 {
		t.Fatalf("all right: %+v %+v", m, m.Score)
	}

	some := map[string]int{}
	for id, a := range all {
		some[id] = a
	}
	p5 := test.Parts["5"][0]
	delete(some, p5)
	delete(some, test.Parts["1"][0])
	m = bank.Mark(test, items, bank.Sheet{Answers: some})
	if len(m.Wrong) != 1 || m.Wrong[0] != p5 || m.Score.ListeningRight != 24 || m.Score.ReadingRight != 24 || m.Total >= 990 {
		t.Fatalf("two left: %+v %+v", m, m.Score)
	}
	if m.Sections[0].Name != "p1" || m.Sections[0].Right != 2 || m.Sections[0].Total != 3 {
		t.Fatalf("part 1: %+v", m.Sections[0])
	}

	m = bank.Mark(test, items, bank.Sheet{})
	if m.Total != 10 || len(m.Wrong) != 12 {
		t.Fatalf("nothing answered: %d, %d wrong", m.Total, len(m.Wrong))
	}
}

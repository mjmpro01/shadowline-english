package bank_test

import (
	"encoding/json"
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

// fullTests is how many full tests the TOEIC file holds.
const fullTests = 3

// The TOEIC file holds twelve mini tests of 50 questions, 25 to listen to and
// 25 to read, and full tests of 200, 100 and 100 in two hours, in the real
// test's seven parts.
func TestTheTOEICFileHoldsMiniAndFullTests(t *testing.T) {
	f, items := toeic(t)
	minis, fulls := 0, 0
	for _, test := range f.Tests {
		listen, read := 0, 0
		for _, q := range bank.AskedIn(test, items) {
			if bank.PartsOf(test)[q.Part-1].Listening {
				listen++
			} else {
				read++
			}
		}
		half, minutes := 25, 30
		if test.IsFull() {
			half, minutes = 100, 120
			fulls++
		} else {
			minis++
		}
		if listen != half || read != half || test.Minutes != minutes {
			t.Fatalf("%s: %d to listen to, %d to read, %d minutes", test.ID, listen, read, test.Minutes)
		}
	}
	if minis != 12 || fulls != fullTests {
		t.Fatalf("%d mini tests and %d full ones", minis, fulls)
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
		"a part 1 item in part 2":         strings.Replace(string(raw), `"part": 1,`, `"part": 2,`, 1),
		"a gap missing":                   strings.Replace(string(raw), "[4]", "", 1),
		"a full test of the wrong length": strings.Replace(string(raw), `"minutes": 120`, `"minutes": 90`, 1),
		"an unknown form":                 strings.Replace(string(raw), `"form": "full"`, `"form": "half"`, 1),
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

// A set of several texts asks five questions, and a full test's part 7 has
// exactly two double and three triple sets.
func TestAFullTestsMultiplePassageRulesAreChecked(t *testing.T) {
	f, _ := toeic(t)
	for name, change := range map[string]func(*bank.File){
		"a set asking four": func(f *bank.File) {
			for i := range f.Items {
				if len(f.Items[i].Texts) > 0 {
					f.Items[i].Questions = f.Items[i].Questions[:4]
					return
				}
			}
		},
		"a set of one text": func(f *bank.File) {
			for i := range f.Items {
				if len(f.Items[i].Texts) > 0 {
					f.Items[i].Texts = f.Items[i].Texts[:1]
					return
				}
			}
		},
		"a set in a mini test": func(f *bank.File) {
			for i, it := range f.Items {
				if len(it.Texts) > 0 {
					f.Tests[0].Parts["7"][0] = it.ID
					_ = i
					return
				}
			}
		},
	} {
		copied := f
		copied.Items = append([]bank.Item{}, f.Items...)
		copied.Tests = append([]bank.Test{}, f.Tests...)
		copied.Tests[0].Parts = map[string][]string{}
		for k, v := range f.Tests[0].Parts {
			copied.Tests[0].Parts[k] = append([]string{}, v...)
		}
		change(&copied)
		raw, err := json.Marshal(copied)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := bank.Parse(raw); err == nil {
			t.Fatalf("%s: accepted", name)
		}
	}
}

// A full test is marked whole, 10 to 990, or a half alone: only that half's
// parts are counted, and it has its own estimate with no total for the other.
func TestMarkingAFullTOEICTestWholeOrByHalf(t *testing.T) {
	f, items := toeic(t)
	var test bank.Test
	for _, ft := range f.Tests {
		if ft.IsFull() {
			test = ft
			break
		}
	}
	all := map[string]int{}
	listening := map[string]int{}
	for _, q := range bank.AskedIn(test, items) {
		all[q.ID] = q.Answer
		if bank.PartsOf(test)[q.Part-1].Listening {
			listening[q.ID] = q.Answer
		}
	}
	m := bank.Mark(test, items, bank.Sheet{Answers: all})
	if m.Total != 990 || m.Score.Out != 100 || len(m.Sections) != 7 || m.Score.Half != "" {
		t.Fatalf("all right: %d %+v", m.Total, m.Score)
	}

	m = bank.Mark(test, items, bank.Sheet{Answers: listening, Half: bank.HalfListening})
	if m.Score.Listening != 495 || m.Score.Reading != 0 || m.Total != 495 || len(m.Sections) != 4 || len(m.Wrong) != 0 {
		t.Fatalf("listening alone: %d %+v %d parts, %d wrong", m.Total, m.Score, len(m.Sections), len(m.Wrong))
	}
	m = bank.Mark(test, items, bank.Sheet{Half: bank.HalfReading})
	if m.Score.Listening != 0 || m.Score.Reading != 5 || len(m.Sections) != 3 || m.Sections[0].Name != "p5" || len(m.Wrong) != 30 {
		t.Fatalf("reading left blank: %d %+v %d wrong", m.Total, m.Score, len(m.Wrong))
	}
}

func TestAskedOfIsTheItemOrItsQuestions(t *testing.T) {
	one := bank.AskedOf(bank.Item{ID: "p5", Part: 5, Answer: 2})
	if len(one) != 1 || one[0] != (bank.Asked{ID: "p5", Answer: 2, Part: 5}) {
		t.Fatalf("a part 5 item: %+v", one)
	}
	set := bank.AskedOf(bank.Item{ID: "p3", Part: 3, Questions: []bank.Question{{ID: "q1", Answer: 1}, {ID: "q2", Answer: 3}}})
	if len(set) != 2 || set[0] != (bank.Asked{ID: "q1", Answer: 1, Part: 3}) || set[1] != (bank.Asked{ID: "q2", Answer: 3, Part: 3}) {
		t.Fatalf("a part 3 set: %+v", set)
	}
}

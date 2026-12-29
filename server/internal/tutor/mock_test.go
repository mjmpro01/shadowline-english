package tutor

import (
	"errors"
	"os"
	"strings"
	"testing"
)

func TestEveryMockPaperIsWhole(t *testing.T) {
	shape := map[string]string{
		MockSpeaking: "read read photo photo answer answer answer info info info opinion",
		MockWriting:  "sentence sentence sentence sentence sentence email email opinion",
	}
	ids, tasks := map[string]bool{}, map[string]bool{}
	for _, p := range MockPapers {
		if ids[p.ID] {
			t.Errorf("paper id %q is taken", p.ID)
		}
		ids[p.ID] = true
		var kinds []string
		for i, it := range p.Items {
			kinds = append(kinds, it.Kind())
			if it.Number != i+1 || it.Max == 0 || mockWeight[p.Skill][it.Kind()] == 0 {
				t.Errorf("%s question %d: %+v", p.ID, i+1, it)
			}
			id := ""
			if it.Speaking != nil {
				id = it.Speaking.ID
			} else {
				id = it.Writing.ID
				if it.Kind() == WritingSentence {
					if len(it.Writing.Use) != 2 || it.Writing.Shows == "" || it.Writing.Scene == "" {
						t.Errorf("%s is missing something: %+v", id, it.Writing)
					}
					if _, err := os.Stat("../../../app/public/toeic/p1/" + it.Writing.Image + ".webp"); err != nil {
						t.Errorf("%s has no photo: %v", id, err)
					}
				}
			}
			if id == "" || tasks[id] {
				t.Errorf("%s question %d is missing, or in another paper: %q", p.ID, it.Number, id)
			}
			tasks[id] = true
		}
		if got := strings.Join(kinds, " "); got != shape[p.Skill] {
			t.Errorf("%s asks %s", p.ID, got)
		}
		// The sections cover every question once, in order.
		next := 1
		for _, s := range p.Sections {
			if s.First != next || s.Last < s.First || p.Items[s.First-1].Kind() != s.Kind || (s.Seconds > 0) != (p.Skill == MockWriting) {
				t.Errorf("%s has section %+v after question %d", p.ID, s, next-1)
			}
			next = s.Last + 1
		}
		if next != len(p.Items)+1 {
			t.Errorf("%s has sections up to question %d of %d", p.ID, next-1, len(p.Items))
		}
	}
	total := 0.0
	for _, weights := range mockWeight {
		for _, w := range weights {
			total += w
		}
	}
	if total != 200 {
		t.Errorf("the shares add up to %v over two papers", total)
	}
}

func TestAMockScoreLeavesOutWhatTheMachineLost(t *testing.T) {
	paper, _ := MockPaperByID("speaking-1")
	report := func(score func(MockItem) int, missing map[int]string) MockReport {
		var r MockReport
		for _, it := range paper.Items {
			m := MockMark{Number: it.Number, Max: it.Max, Kind: it.Kind(), Score: score(it), Missing: missing[it.Number]}
			if m.Missing != "" {
				m.Score = 0
			}
			r.Items = append(r.Items, m)
		}
		return r
	}
	full := func(it MockItem) int { return it.Max }
	for _, c := range []struct {
		name string
		r    MockReport
		want int
	}{
		{"everything right", report(full, nil), 200},
		{"nothing right", report(func(MockItem) int { return 0 }, nil), 0},
		{"the opinion not answered", report(full, map[int]string{11: "blank"}), 140},
		{"the opinion's recording lost", report(full, map[int]string{11: "failed"}), 200},
		{"one of two photos silent", report(full, map[int]string{3: "silent"}), 190},
		{"nothing at all", MockReport{}, 0},
	} {
		if got := c.r.Score(MockSpeaking); got != c.want {
			t.Errorf("%s: %d, want %d", c.name, got, c.want)
		}
	}
}

func TestTheMockGraderIsToldWhatItNeeds(t *testing.T) {
	speaking, _ := MockPaperByID("speaking-1")
	photo, _ := speaking.Item(3)
	info, _ := speaking.Item(9)
	m := MockMessages(MockSpeaking, []MockAnswer{{Item: photo, Text: "A woman pays.", Seconds: 21.6}, {Item: info, Text: "No, it is not."}}, "")
	all := m[0].Content + m[1].Content
	for _, want := range []string{"Question 3 (out of 3)", "green apron", "used about 22", "A woman pays.", "Lunch (not provided)", "Never comment on pronunciation", "tag vi"} {
		if !strings.Contains(all, want) {
			t.Errorf("the grader is not told %q", want)
		}
	}
	writing, _ := MockPaperByID("writing-1")
	sentence, _ := writing.Item(1)
	w := MockMessages(MockWriting, []MockAnswer{{Item: sentence, Text: "The woman uses a machine."}}, "en")
	if !strings.Contains(w[1].Content, "The two words: woman / machine") || !strings.Contains(w[1].Content, "office copier") {
		t.Errorf("the grader is sent %s", w[1].Content)
	}
	if strings.Contains(all+w[0].Content, "%!") {
		t.Error("the prompt's placeholders do not match")
	}
}

func TestMockMarksAreHeldToTheQuestionsSent(t *testing.T) {
	paper, _ := MockPaperByID("writing-1")
	one, _ := paper.Item(1)
	six, _ := paper.Item(6)
	sent := []MockAnswer{{Item: one}, {Item: six}}
	got, err := ParseMock("Here:\n"+`{"answers": [{"number": 6, "score": 9, "comment": "ok"}, {"number": 1, "score": 2.5, "comment": " good ",
		"corrections": [{"original": "a", "corrected": "a"}, {"original": "a", "corrected": "b"}, {"original": "b", "corrected": "c"}, {"original": "c", "corrected": "d"}]},
		{"number": 8, "score": 5}], "level": "b1", "summary": "Fine.", "tips": [""]}`, sent)
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Items) != 2 || got.Items[0].Score != 2 || len(got.Items[0].Corrections) != 2 || got.Items[1].Score != 4 ||
		got.Items[1].Corrections == nil || got.Level != "B1" || got.Strengths == nil || len(got.Tips) != 0 {
		t.Fatalf("read as %+v", got)
	}
	for _, bad := range []string{"Nice!", `{"summary": "Fine.", "answers": [{"number": 1, "score": 2}]}`, `{"answers": []}`} {
		if _, err := ParseMock(bad, sent); !errors.Is(err, ErrBadGrade) {
			t.Errorf("%s: %v", bad, err)
		}
	}
}

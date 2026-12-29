package tutor

import (
	"os"
	"strings"
	"testing"
)

// respelled are words Whisper writes as figures or short forms, so that they
// never match the text. Numbers up to twenty are matched (words.py).
var respelled = map[string]bool{
	"thirty": true, "forty": true, "fifty": true, "sixty": true, "seventy": true, "eighty": true, "ninety": true,
	"hundred": true, "thousand": true, "percent": true, "dollars": true, "doctor": true, "mister": true, "quarter": true,
}

func TestEverySpeakingTaskIsWhole(t *testing.T) {
	seen := map[string]bool{}
	kinds := map[string]int{}
	for _, task := range SpeakingTasks {
		if seen[task.ID] || task.ID == "" || len(task.ID) > 40 {
			t.Errorf("task id %q is taken, empty or too long", task.ID)
		}
		seen[task.ID] = true
		kinds[task.Kind]++
		if task.Title == "" || task.Level == "" || task.Prep <= 0 || task.Speak <= 0 || task.Prompt() == "" {
			t.Errorf("%s is missing something: %+v", task.ID, task)
		}
		switch task.Kind {
		case SpeakingRead:
			// Read at an easy pace, the text has to fit in the time.
			if n := len(strings.Fields(task.Text)); n < 40 || n > 80 {
				t.Errorf("%s has %d words to read in %d seconds", task.ID, n, task.Speak)
			}
			for _, w := range strings.Fields(strings.ToLower(task.Text)) {
				if respelled[strings.Trim(w, ".,?!")] {
					t.Errorf("%s has %q, which the transcriber writes another way", task.ID, w)
				}
			}
		case SpeakingPhoto:
			if task.Shows == "" || task.Scene == "" {
				t.Errorf("%s does not say what its photo shows", task.ID)
			}
			if _, err := os.Stat("../../../app/public/toeic/p1/" + task.Image + ".webp"); err != nil {
				t.Errorf("%s has no photo: %v", task.ID, err)
			}
		case SpeakingAnswer:
			if task.Set == "" || task.Situation == "" || task.Question == "" {
				t.Errorf("%s is missing its question or situation", task.ID)
			}
		case SpeakingInfo:
			if task.Set == "" || task.Info == "" || task.Question == "" || (task.Look > 0) != (task.Number == 1) {
				t.Errorf("%s is missing its page or question, or is read at the wrong time", task.ID)
			}
		case SpeakingOpinion:
			if task.Question == "" {
				t.Errorf("%s asks nothing", task.ID)
			}
		default:
			t.Errorf("%s is of no kind the database knows: %q", task.ID, task.Kind)
		}
	}
	if kinds[SpeakingRead] == 0 || kinds[SpeakingPhoto] == 0 || kinds[SpeakingAnswer]%3 != 0 || kinds[SpeakingInfo]%3 != 0 {
		t.Errorf("kinds: %v", kinds)
	}
}

func TestTheGraderIsToldThePhotoAndNotToJudgeTheVoice(t *testing.T) {
	task, ok := SpeakingTaskByID("photo-market")
	if !ok {
		t.Fatal("no photo-market")
	}
	m := SpeakingGradeMessages(task, "I see many fruit.", 12.4, "")
	if len(m) != 2 || m[1].Content != "I see many fruit." {
		t.Fatalf("messages: %+v", m)
	}
	for _, want := range []string{"wicker baskets", "used about 12", "no more than 60 words", "Never comment on pronunciation", "tag vi"} {
		if !strings.Contains(m[0].Content, want) {
			t.Errorf("the grader is not told %q", want)
		}
	}
	if strings.Contains(m[0].Content, "%!") {
		t.Error("the prompt's placeholders do not match")
	}
}

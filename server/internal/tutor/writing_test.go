package tutor

import (
	"strings"
	"testing"
)

func TestTheMarksAreReadAndHeldToTheirRange(t *testing.T) {
	answer := "Here you are:\n```json\n" + `{"scores": {"task": 4, "grammar": 9, "vocabulary": -1, "organisation": 3},
		"level": "b1", "summary": " Bài viết rõ ý. ", "strengths": ["Mở đầu lịch sự", " "],
		"corrections": [
			{"original": "I can comes on Friday.", "corrected": "I can come on Friday.", "why": "Sau can dùng động từ nguyên mẫu.", "vi": "Tôi có thể đến vào thứ Sáu."},
			{"original": "Thanks.", "corrected": "Thanks.", "why": "", "vi": ""},
			{"original": "", "corrected": "Hello.", "why": "", "vi": ""}
		],
		"improved": "Hi Minh, ...", "tips": []}` + "\n```"
	g, err := ParseGrade(answer)
	if err != nil {
		t.Fatal(err)
	}
	if g.Scores != (WritingScores{Task: 4, Grammar: 5, Vocabulary: 0, Organisation: 3}) || g.Scores.Score() != 60 {
		t.Fatalf("scores %+v, score %d", g.Scores, g.Scores.Score())
	}
	if g.Level != "B1" || g.Summary != "Bài viết rõ ý." || len(g.Strengths) != 1 || g.Tips == nil {
		t.Fatalf("got %+v", g)
	}
	if len(g.Corrections) != 1 || g.Corrections[0].Corrected != "I can come on Friday." {
		t.Fatalf("corrections %+v", g.Corrections)
	}
}

func TestMarksWithoutASummaryAreNotAReport(t *testing.T) {
	for _, answer := range []string{"Good job!", `{"scores": {"task": 3}}`, `{"summary": `} {
		if _, err := ParseGrade(answer); err == nil {
			t.Fatalf("%q was taken for marks", answer)
		}
	}
}

func TestTheGraderIsToldTheTaskAndTheLanguage(t *testing.T) {
	task, ok := WritingTaskByID("email-team-lunch", "")
	if !ok {
		t.Fatal("no such task")
	}
	sent := GradeMessages(task, "Hi Minh, I can come.", "en")
	if !strings.Contains(sent[0].Content, "Team lunch next Friday") || !strings.Contains(sent[0].Content, "the tag en") ||
		!strings.Contains(sent[0].Content, "50 to 150 words") || sent[1].Content != "Hi Minh, I can come." {
		t.Fatalf("sent %+v", sent)
	}
	if sent := GradeMessages(task, "x", ""); !strings.Contains(sent[0].Content, "the tag vi") {
		t.Fatal("no language falls back to Vietnamese")
	}

	free, _ := WritingTaskByID(FreeTask, "  My first job  ")
	if free.Title != "My first job" || !strings.Contains(free.Prompt, "My first job") {
		t.Fatalf("free task %+v", free)
	}
	if _, ok := WritingTaskByID("nope", ""); ok {
		t.Fatal("an unknown task was found")
	}
	seen := map[string]bool{}
	for _, task := range WritingTasks {
		if seen[task.ID] || task.ID == FreeTask || task.MinWords >= task.MaxWords {
			t.Fatalf("task %+v", task)
		}
		seen[task.ID] = true
	}
}

package bank

import (
	"math"
	"strconv"
)

// Sections of a test, in the order they are taken.
const (
	SectionGV        = "gv"
	SectionReading   = "reading"
	SectionListening = "listening"
	SectionSpeaking  = "speaking"
)

// Pass is the total that passes a level's test: "Đạt A2".
const Pass = 70

// Spoken is how much of a speaking item the browser heard. It is the
// browser's to say: the server hears nothing.
type Spoken struct {
	Heard int `json:"heard"`
	Total int `json:"total"`
}

// Sheet is a learner's answers to a test: the option chosen for each
// question, by its id, and what was heard of each speaking item said aloud.
type Sheet struct {
	Answers map[string]int    `json:"answers"`
	Spoken  map[string]Spoken `json:"spoken"`
	// Half is the half of a full TOEIC test taken alone (HalfListening or
	// HalfReading); empty for the whole test.
	Half string `json:"half,omitempty"`
}

// Section is how a learner did on one section.
type Section struct {
	Name    string `json:"name"`
	Right   int    `json:"right"`
	Total   int    `json:"total"`
	Percent int    `json:"percent"`
	// Counted is false for speaking taken where the browser could not listen:
	// it is left out of the total rather than marked zero.
	Counted bool `json:"counted"`
}

// Marked is a test marked.
type Marked struct {
	Sections []Section `json:"sections"`
	Total    int       `json:"total"`
	// Wrong is the grammar and vocabulary items answered wrong, or left: the
	// ones that come back in Ôn lỗi sai.
	Wrong []string `json:"wrong"`
	// Tags is how many wrong answers each grammar point or topic had.
	Tags map[string]int `json:"tags"`
	// Score is a TOEIC mini test's estimated score; Total is then its sum.
	Score *Score `json:"score,omitempty"`
}

// Score is a TOEIC mini test's estimated score: each half's right answers
// turned into the real test's 5 to 495, and their sum, 10 to 990.
type Score struct {
	Listening      int `json:"listening"`
	Reading        int `json:"reading"`
	ListeningRight int `json:"listeningRight"`
	ReadingRight   int `json:"readingRight"`
	Out            int `json:"out"` // questions in each half
	// Half is the half taken alone, when it was; the other's score is 0.
	Half string `json:"half,omitempty"`
}

// Mark marks a sheet against a test, its items looked up by id. Every section
// is worth the same in the total, as in a level exam.
func Mark(t Test, items map[string]Item, sheet Sheet) Marked {
	if t.IsTOEIC() {
		return MarkTOEIC(t, items, sheet)
	}
	m := Marked{Wrong: []string{}, Tags: map[string]int{}}
	choose := func(id string, answer int) bool {
		got, ok := sheet.Answers[id]
		return ok && got == answer
	}

	gv := Section{Name: SectionGV, Counted: true}
	for _, id := range t.GV {
		it := items[id]
		gv.Total++
		if choose(id, it.Answer) {
			gv.Right++
			continue
		}
		m.Wrong = append(m.Wrong, id)
		m.Tags[it.Tag]++
	}
	m.Sections = append(m.Sections, gv)

	for _, part := range []struct{ name, id string }{{SectionReading, t.Reading}, {SectionListening, t.Listening}} {
		s := Section{Name: part.name, Counted: true}
		for _, q := range items[part.id].Questions {
			s.Total++
			if choose(q.ID, q.Answer) {
				s.Right++
			}
		}
		m.Sections = append(m.Sections, s)
	}

	sp := Section{Name: SectionSpeaking}
	heard, total := 0, 0
	for _, id := range t.Speaking {
		got, ok := sheet.Spoken[id]
		if !ok || got.Total <= 0 {
			continue
		}
		sp.Counted = true
		total += min(got.Total, 100)
		heard += max(0, min(got.Heard, got.Total, 100))
	}
	sp.Right, sp.Total = heard, total
	m.Sections = append(m.Sections, sp)

	sum, counted := 0.0, 0
	for i := range m.Sections {
		s := &m.Sections[i]
		if s.Total > 0 {
			s.Percent = int(math.Round(100 * float64(s.Right) / float64(s.Total)))
		}
		if s.Counted {
			sum += float64(s.Percent)
			counted++
		}
	}
	if counted > 0 {
		m.Total = int(math.Round(sum / float64(counted)))
	}
	return m
}

// The TOEIC halves' estimated scores, by right answers out of 25. They are an
// estimate, not ETS's conversion (which is not published, and changes with
// each form): read off the real test's proportions, a little more generous in
// listening, as it is.
var (
	toeicListening = []int{5, 15, 25, 40, 55, 70, 85, 100, 120, 140, 160, 180, 200,
		220, 245, 270, 295, 320, 345, 370, 395, 420, 445, 470, 485, 495}
	toeicReading = []int{5, 10, 15, 25, 35, 50, 65, 80, 95, 115, 135, 155, 175,
		195, 215, 240, 265, 290, 315, 340, 365, 390, 415, 440, 465, 495}
)

// ToeicScaled is a half's estimated score for right answers out of out.
func ToeicScaled(right, out int, listening bool) int {
	table := toeicReading
	if listening {
		table = toeicListening
	}
	if out <= 0 {
		return table[0]
	}
	right = max(0, min(right, out))
	return table[int(math.Round(float64(right)*float64(len(table)-1)/float64(out)))]
}

// MarkTOEIC marks a TOEIC mini test: right answers by part, each half's
// estimated score, and the part 5 sentences answered wrong for Ôn lỗi sai.
func MarkTOEIC(t Test, items map[string]Item, sheet Sheet) Marked {
	m := Marked{Wrong: []string{}, Tags: map[string]int{}}
	parts := map[int]*Section{}
	specs := PartsOf(t)
	for _, p := range specs {
		parts[p.Part] = &Section{Name: "p" + strconv.Itoa(p.Part), Counted: InHalf(p, sheet.Half)}
	}
	score := Score{}
	listenOut, readOut := 0, 0
	for _, q := range AskedIn(t, items) {
		s := parts[q.Part]
		if !s.Counted {
			continue
		}
		s.Total++
		listening := specs[q.Part-1].Listening
		if listening {
			listenOut++
		} else {
			readOut++
		}
		if got, ok := sheet.Answers[q.ID]; ok && got == q.Answer {
			s.Right++
			if listening {
				score.ListeningRight++
			} else {
				score.ReadingRight++
			}
			continue
		}
		if q.Part == 5 {
			m.Wrong = append(m.Wrong, q.ID)
			m.Tags[items[q.ID].Tag]++
		}
	}
	for _, p := range specs {
		s := parts[p.Part]
		if !s.Counted {
			continue
		}
		if s.Total > 0 {
			s.Percent = int(math.Round(100 * float64(s.Right) / float64(s.Total)))
		}
		m.Sections = append(m.Sections, *s)
	}
	score.Out = max(listenOut, readOut)
	score.Half = sheet.Half
	// A half taken alone has its own estimate, 5 to 495, and no total out of
	// 990: the other half was not taken, which is not the same as all wrong.
	if listenOut > 0 {
		score.Listening = ToeicScaled(score.ListeningRight, listenOut, true)
	}
	if readOut > 0 {
		score.Reading = ToeicScaled(score.ReadingRight, readOut, false)
	}
	m.Score = &score
	m.Total = score.Listening + score.Reading
	return m
}

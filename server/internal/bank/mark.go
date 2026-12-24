package bank

import "math"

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
}

// Mark marks a sheet against a test, its items looked up by id. Every section
// is worth the same in the total, as in a level exam.
func Mark(t Test, items map[string]Item, sheet Sheet) Marked {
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

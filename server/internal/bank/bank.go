// Package bank is the question bank: questions by level (A1 to B2) in four
// skills — grammar and vocabulary, reading, listening and speaking — written
// for Shadowline and kept in the repository (server/internal/db/data/bank),
// with the full tests made from them. Every feature that asks a question about
// English, rather than about one word, draws from it. See docs/bank.md.
//
// This package is the content's shape and rules, with no database: the seeder
// checks the files with it, and the store marks answers with it.
package bank

import (
	"encoding/json"
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

// Levels, in order.
var Levels = []string{"A1", "A2", "B1", "B2"}

// TOEIC is the bank's TOEIC practice: mini tests in the seven parts of the
// TOEIC Listening and Reading test, written for Shadowline. Its file is kept
// beside the levels' and seeded with them.
const TOEIC = "TOEIC"

// Files is the bank's files, as their level (or TOEIC) names them.
var Files = append(append([]string{}, Levels...), TOEIC)

// Item types.
const (
	TypeGV        = "gv"        // a sentence with a gap and four options
	TypeReading   = "reading"   // a passage with questions
	TypeListening = "listening" // a script read aloud, with questions
	TypeSpeaking  = "speaking"  // a sentence to read, or a question to answer, aloud

	// TOEIC parts 1, 2 and 6. Parts 3 and 4 are listening items, part 5 is
	// gv and part 7 is reading, each with its part.
	TypeP1 = "p1" // a photo, and four statements heard
	TypeP2 = "p2" // a question heard, and three replies
	TypeP6 = "p6" // a text with four numbered gaps
)

// Question kinds inside a reading or listening item.
const (
	KindChoice = "choice"
	KindTF     = "tf" // True / False / Not given
)

// Speaking modes.
const (
	ModeRead   = "read"
	ModeAnswer = "answer"
)

// Question is one question about a passage or a script.
type Question struct {
	ID      string   `json:"id"`
	Kind    string   `json:"kind"`
	Q       string   `json:"q"`
	Options []string `json:"options"`
	Answer  int      `json:"answer"`
	Explain string   `json:"explain"`
}

// Line is one line of a listening script.
type Line struct {
	Speaker string `json:"speaker"` // A or B
	Name    string `json:"name"`
	Text    string `json:"text"`
}

// Passage is one text of a multiple-passage set.
type Passage struct {
	Kind  string `json:"kind"`
	Title string `json:"title"`
	Text  string `json:"text"`
}

// Item is one entry of the bank. Which fields it has depends on its type.
type Item struct {
	ID    string `json:"id"`
	Type  string `json:"type"`
	Part  int    `json:"part,omitempty"`  // TOEIC: its part, 1 to 7
	Skill string `json:"skill,omitempty"` // gv: grammar or vocab
	Tag   string `json:"tag,omitempty"`   // gv: the grammar point or topic

	// gv
	Stem    string   `json:"stem,omitempty"`
	Options []string `json:"options,omitempty"`
	Answer  int      `json:"answer"`
	Explain string   `json:"explain,omitempty"`

	// reading and listening
	Title     string     `json:"title,omitempty"`
	Kind      string     `json:"kind,omitempty"` // reading: note, email, article…
	Lines     []Line     `json:"lines,omitempty"`
	Questions []Question `json:"questions,omitempty"`

	// reading: the passage; speaking: the sentence, or the question asked
	Text string `json:"text,omitempty"`
	// reading, TOEIC part 7 of a full test: the two or three texts of a
	// multiple-passage set, read together, in place of Text.
	Texts []Passage `json:"texts,omitempty"`

	// speaking
	Mode     string   `json:"mode,omitempty"`
	Vi       string   `json:"vi,omitempty"`
	Model    string   `json:"model,omitempty"`
	Keywords []string `json:"keywords,omitempty"`

	// TOEIC part 1: the photo (app/public/toeic/p1/<image>.webp), the scene it
	// shows in Vietnamese, shown until the photo exists, and the prompt it was
	// made from. Parts 1 and 2 are heard: their lines are what is read aloud,
	// the options with their letters.
	Image string `json:"image,omitempty"`
	Scene string `json:"scene,omitempty"`
	Photo string `json:"photo,omitempty"`
}

// Test is one full test: its items by section.
type Test struct {
	ID        string   `json:"id"`
	Title     string   `json:"title"`
	Minutes   int      `json:"minutes"`
	GV        []string `json:"gv,omitempty"`
	Reading   string   `json:"reading,omitempty"`
	Listening string   `json:"listening,omitempty"`
	Speaking  []string `json:"speaking,omitempty"`
	// Parts is a TOEIC test's items, by part ("1" to "7").
	Parts map[string][]string `json:"parts,omitempty"`
	// Form is a TOEIC test's: FormFull for the whole test, empty for a mini
	// test.
	Form string `json:"form,omitempty"`
}

// FormFull is a full TOEIC test: 200 questions in two hours, as the real one.
const FormFull = "full"

// IsTOEIC is a TOEIC test, made of parts rather than sections.
func (t Test) IsTOEIC() bool { return len(t.Parts) > 0 }

// IsFull is a full TOEIC test.
func (t Test) IsFull() bool { return t.Form == FormFull }

// PartsOf is the parts a TOEIC test is made of, by its form.
func PartsOf(t Test) []ToeicPart {
	if t.IsFull() {
		return ToeicFullParts
	}
	return ToeicParts
}

// ItemIDs is every item a test uses, in the order it is taken.
func (t Test) ItemIDs() []string {
	if t.IsTOEIC() {
		var out []string
		for _, p := range PartsOf(t) {
			out = append(out, t.Parts[strconv.Itoa(p.Part)]...)
		}
		return out
	}
	return append(append(append([]string{}, t.GV...), t.Reading, t.Listening), t.Speaking...)
}

// ToeicPart is one part of a TOEIC mini test: its items' type, and how many
// items (or for part 7, questions) it has.
type ToeicPart struct {
	Part      int
	Type      string
	Listening bool
	Items     int // 0: any number
	Questions int // per item; 0: what the type has
}

// ToeicParts is a mini test of 50 questions, in the real test's proportions:
// 25 to listen to, 25 to read.
var ToeicParts = []ToeicPart{
	{Part: 1, Type: TypeP1, Listening: true, Items: 3},
	{Part: 2, Type: TypeP2, Listening: true, Items: 7},
	{Part: 3, Type: TypeListening, Listening: true, Items: 3, Questions: 3},
	{Part: 4, Type: TypeListening, Listening: true, Items: 2, Questions: 3},
	{Part: 5, Type: TypeGV, Items: 12},
	{Part: 6, Type: TypeP6, Items: 1, Questions: 4},
	{Part: 7, Type: TypeReading},
}

// ToeicFullParts is the full test: 200 questions, 100 heard and 100 read,
// as the real TOEIC Listening and Reading test has them.
var ToeicFullParts = []ToeicPart{
	{Part: 1, Type: TypeP1, Listening: true, Items: 6},
	{Part: 2, Type: TypeP2, Listening: true, Items: 25},
	{Part: 3, Type: TypeListening, Listening: true, Items: 13, Questions: 3},
	{Part: 4, Type: TypeListening, Listening: true, Items: 10, Questions: 3},
	{Part: 5, Type: TypeGV, Items: 30},
	{Part: 6, Type: TypeP6, Items: 4, Questions: 4},
	{Part: 7, Type: TypeReading},
}

// ToeicPart7 is how many questions part 7 has in all, in a mini test.
const ToeicPart7 = 9

// Part 7 of a full test: its single passages' questions, and its
// multiple-passage sets (two double, three triple) of five questions each.
const (
	ToeicFullSingle  = 29
	ToeicFullDoubles = 2
	ToeicFullTriples = 3
	ToeicMultiAsked  = 5
)

// The time a full test takes, and each half alone.
const (
	ToeicFullMinutes      = 120
	ToeicListeningMinutes = 45
	ToeicReadingMinutes   = 75
)

// The halves a full test can be taken in alone.
const (
	HalfListening = "listening"
	HalfReading   = "reading"
)

// InHalf says whether a part belongs to the half asked for; every part does
// when the whole test is taken.
func InHalf(p ToeicPart, half string) bool {
	switch half {
	case HalfListening:
		return p.Listening
	case HalfReading:
		return !p.Listening
	}
	return true
}

// Asked is one question a test asks: its id (an item's for parts 1, 2 and 5
// and the level tests' grammar items, otherwise a question's), its answer, and
// the part or section it belongs to.
type Asked struct {
	ID     string
	Answer int
	Part   int
}

// AskedIn is every question a test asks that is answered by choosing.
func AskedIn(t Test, items map[string]Item) []Asked {
	var out []Asked
	if !t.IsTOEIC() {
		for _, id := range t.GV {
			out = append(out, Asked{ID: id, Answer: items[id].Answer})
		}
		for _, pid := range []string{t.Reading, t.Listening} {
			for _, q := range items[pid].Questions {
				out = append(out, Asked{ID: q.ID, Answer: q.Answer})
			}
		}
		return out
	}
	for _, id := range t.ItemIDs() {
		out = append(out, AskedOf(items[id])...)
	}
	return out
}

// AskedOf is the questions one TOEIC item asks: the item itself for parts 1,
// 2 and 5, otherwise its questions.
func AskedOf(it Item) []Asked {
	if len(it.Questions) == 0 {
		return []Asked{{ID: it.ID, Answer: it.Answer, Part: it.Part}}
	}
	out := make([]Asked, len(it.Questions))
	for i, q := range it.Questions {
		out[i] = Asked{ID: q.ID, Answer: q.Answer, Part: it.Part}
	}
	return out
}

// File is one level's file.
type File struct {
	Level string `json:"level"`
	Items []Item `json:"items"`
	Tests []Test `json:"tests"`
}

// Sizes of a test's sections.
const (
	TestGV       = 20
	TestSpeaking = 4
	Questions    = 5 // per passage or script
)

var (
	idPattern    = regexp.MustCompile(`^(a1|a2|b1|b2)-(gv|rd|ls|sp)-\d{2,3}$`)
	toeicPattern = regexp.MustCompile(`^toeic-p([1-7])-\d{2,3}$`)
	blank        = regexp.MustCompile(`\[(\d)\]`)
	vietnam      = regexp.MustCompile(`[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]`)
)

// Parse reads one level's file and checks it: the rules docs/bank.md lists,
// so that a file which loads is one every feature can use.
func Parse(raw []byte) (File, error) {
	var f File
	if err := json.Unmarshal(raw, &f); err != nil {
		return f, err
	}
	if f.Level == TOEIC {
		return f, parseTOEIC(f)
	}
	if !knownLevel(f.Level) {
		return f, fmt.Errorf("unknown level %q", f.Level)
	}
	prefix := strings.ToLower(f.Level) + "-"
	byID := map[string]Item{}
	for _, it := range f.Items {
		if !idPattern.MatchString(it.ID) || !strings.HasPrefix(it.ID, prefix) {
			return f, fmt.Errorf("%s: an id is the level, the type and a number", it.ID)
		}
		if _, dup := byID[it.ID]; dup {
			return f, fmt.Errorf("%s: used twice", it.ID)
		}
		if err := checkItem(it); err != nil {
			return f, fmt.Errorf("%s: %w", it.ID, err)
		}
		byID[it.ID] = it
	}
	inTest := map[string]string{}
	for _, t := range f.Tests {
		if t.ID == "" || t.Title == "" || t.Minutes < 5 {
			return f, fmt.Errorf("test %q: needs an id, a title and its minutes", t.ID)
		}
		if len(t.GV) != TestGV || len(t.Speaking) != TestSpeaking {
			return f, fmt.Errorf("test %s: %d grammar and %d speaking items, wants %d and %d", t.ID, len(t.GV), len(t.Speaking), TestGV, TestSpeaking)
		}
		want := map[string]string{t.Reading: TypeReading, t.Listening: TypeListening}
		for _, id := range t.GV {
			want[id] = TypeGV
		}
		for _, id := range t.Speaking {
			want[id] = TypeSpeaking
		}
		if len(want) != TestGV+TestSpeaking+2 {
			return f, fmt.Errorf("test %s: an item is listed twice", t.ID)
		}
		for id, typ := range want {
			it, ok := byID[id]
			if !ok || it.Type != typ {
				return f, fmt.Errorf("test %s: %q is not a %s item of this level", t.ID, id, typ)
			}
			if other, used := inTest[id]; used {
				return f, fmt.Errorf("test %s: %s is already in test %s", t.ID, id, other)
			}
			inTest[id] = t.ID
		}
	}
	return f, nil
}

// parseTOEIC checks the TOEIC file: every item in its part, and every test
// made of the parts ToeicParts lists.
func parseTOEIC(f File) error {
	byID := map[string]Item{}
	for _, it := range f.Items {
		m := toeicPattern.FindStringSubmatch(it.ID)
		if m == nil {
			return fmt.Errorf("%s: a TOEIC id is toeic, the part and a number", it.ID)
		}
		if _, dup := byID[it.ID]; dup {
			return fmt.Errorf("%s: used twice", it.ID)
		}
		part, _ := strconv.Atoi(m[1])
		spec := ToeicParts[part-1]
		if it.Part != part || it.Type != spec.Type {
			return fmt.Errorf("%s: part %d is a %s item", it.ID, part, spec.Type)
		}
		if err := checkItem(it); err != nil {
			return fmt.Errorf("%s: %w", it.ID, err)
		}
		if spec.Questions > 0 && len(it.Questions) != spec.Questions {
			return fmt.Errorf("%s: part %d has %d questions a set", it.ID, part, spec.Questions)
		}
		if len(it.Texts) > 0 && part != 7 {
			return fmt.Errorf("%s: only part 7 has sets of several texts", it.ID)
		}
		byID[it.ID] = it
	}
	inTest := map[string]string{}
	for _, t := range f.Tests {
		if t.ID == "" || t.Title == "" || t.Minutes < 5 || !t.IsTOEIC() {
			return fmt.Errorf("test %q: needs an id, a title, its minutes and its parts", t.ID)
		}
		if t.Form != "" && !t.IsFull() {
			return fmt.Errorf("test %s: form is %q or none", t.ID, FormFull)
		}
		if t.IsFull() && t.Minutes != ToeicFullMinutes {
			return fmt.Errorf("test %s: a full test is %d minutes", t.ID, ToeicFullMinutes)
		}
		specs := PartsOf(t)
		if len(t.Parts) != len(specs) {
			return fmt.Errorf("test %s: has %d parts, wants %d", t.ID, len(t.Parts), len(specs))
		}
		for _, spec := range specs {
			ids := t.Parts[strconv.Itoa(spec.Part)]
			if spec.Items > 0 && len(ids) != spec.Items {
				return fmt.Errorf("test %s: part %d has %d items, wants %d", t.ID, spec.Part, len(ids), spec.Items)
			}
			questions := 0
			for _, id := range ids {
				it, ok := byID[id]
				if !ok || it.Part != spec.Part {
					return fmt.Errorf("test %s: %q is not a part %d item", t.ID, id, spec.Part)
				}
				if other, used := inTest[id]; used {
					return fmt.Errorf("test %s: %s is already in test %s", t.ID, id, other)
				}
				inTest[id] = t.ID
				questions += len(it.Questions)
				if len(it.Texts) > 0 && !t.IsFull() {
					return fmt.Errorf("test %s: %s is a set of several texts, for a full test", t.ID, id)
				}
			}
			if spec.Part != 7 {
				continue
			}
			if !t.IsFull() {
				if questions != ToeicPart7 {
					return fmt.Errorf("test %s: part 7 has %d questions, wants %d", t.ID, questions, ToeicPart7)
				}
				continue
			}
			single, doubles, triples := 0, 0, 0
			for _, id := range ids {
				switch it := byID[id]; len(it.Texts) {
				case 0:
					single += len(it.Questions)
				case 2:
					doubles++
				case 3:
					triples++
				}
			}
			if single != ToeicFullSingle || doubles != ToeicFullDoubles || triples != ToeicFullTriples {
				return fmt.Errorf("test %s: part 7 has %d single-passage questions, %d double and %d triple sets; wants %d, %d and %d",
					t.ID, single, doubles, triples, ToeicFullSingle, ToeicFullDoubles, ToeicFullTriples)
			}
		}
	}
	return nil
}

func knownLevel(level string) bool {
	for _, l := range Levels {
		if l == level {
			return true
		}
	}
	return false
}

func checkItem(it Item) error {
	switch it.Type {
	case TypeGV:
		if it.Skill != "grammar" && it.Skill != "vocab" {
			return fmt.Errorf("skill is grammar or vocab")
		}
		if it.Tag == "" {
			return fmt.Errorf("needs a tag")
		}
		if strings.Count(it.Stem, "___") != 1 {
			return fmt.Errorf("the stem has exactly one ___")
		}
		return checkChoice(it.Options, it.Answer, it.Explain, 4)
	case TypeReading, TypeListening:
		if it.Title == "" {
			return fmt.Errorf("needs a title")
		}
		if it.Type == TypeReading && len(it.Texts) > 0 {
			if it.Text != "" || len(it.Texts) < 2 || len(it.Texts) > 3 {
				return fmt.Errorf("a set of several texts has two or three, and no text of its own")
			}
			for i, p := range it.Texts {
				if strings.TrimSpace(p.Kind) == "" || strings.TrimSpace(p.Title) == "" || strings.TrimSpace(p.Text) == "" {
					return fmt.Errorf("text %d: needs its kind, title and words", i+1)
				}
			}
		} else if it.Type == TypeReading && strings.TrimSpace(it.Text) == "" {
			return fmt.Errorf("a passage needs its text")
		}
		if it.Type == TypeListening {
			if len(it.Lines) < 2 {
				return fmt.Errorf("a script needs its lines")
			}
			for i, l := range it.Lines {
				if (l.Speaker != "A" && l.Speaker != "B") || strings.TrimSpace(l.Text) == "" {
					return fmt.Errorf("line %d: speaker A or B, and its words", i+1)
				}
			}
		}
		if it.Part == 0 && len(it.Questions) != Questions {
			return fmt.Errorf("has %d questions, wants %d", len(it.Questions), Questions)
		}
		if it.Part > 0 && len(it.Texts) > 0 && len(it.Questions) != ToeicMultiAsked {
			return fmt.Errorf("a set of several texts has %d questions, wants %d", len(it.Questions), ToeicMultiAsked)
		}
		if it.Part > 0 && len(it.Texts) == 0 && (len(it.Questions) < 2 || len(it.Questions) > 4) {
			return fmt.Errorf("has %d questions, wants 2 to 4", len(it.Questions))
		}
		for i, q := range it.Questions {
			if q.ID != fmt.Sprintf("%s-q%d", it.ID, i+1) {
				return fmt.Errorf("question %d: its id is %s-q%d", i+1, it.ID, i+1)
			}
			if q.Kind != KindChoice && q.Kind != KindTF {
				return fmt.Errorf("question %d: kind is choice or tf", i+1)
			}
			if strings.TrimSpace(q.Q) == "" {
				return fmt.Errorf("question %d: needs its question", i+1)
			}
			if err := checkChoice(q.Options, q.Answer, q.Explain, 0); err != nil {
				return fmt.Errorf("question %d: %w", i+1, err)
			}
		}
	case TypeSpeaking:
		if strings.TrimSpace(it.Text) == "" || !vietnam.MatchString(strings.ToLower(it.Vi)) {
			return fmt.Errorf("needs its text and what it means in Vietnamese")
		}
		switch it.Mode {
		case ModeRead:
		case ModeAnswer:
			if it.Model == "" || len(it.Keywords) == 0 {
				return fmt.Errorf("an answer prompt needs a model answer and its keywords")
			}
			for _, k := range it.Keywords {
				if !strings.Contains(strings.ToLower(it.Model), strings.ToLower(k)) {
					return fmt.Errorf("keyword %q is not in the model answer", k)
				}
			}
		default:
			return fmt.Errorf("mode is read or answer")
		}
	case TypeP1, TypeP2:
		want := 4
		if it.Type == TypeP2 {
			want = 3
			if strings.TrimSpace(it.Text) == "" {
				return fmt.Errorf("needs the question heard")
			}
		} else if it.Image == "" || !vietnam.MatchString(strings.ToLower(it.Scene)) {
			return fmt.Errorf("needs its photo, and the scene in Vietnamese")
		}
		if len(it.Lines) < want {
			return fmt.Errorf("needs the lines read aloud")
		}
		return checkChoice(it.Options, it.Answer, it.Explain, want)
	case TypeP6:
		if it.Title == "" || len(it.Questions) == 0 {
			return fmt.Errorf("needs a title and its gaps")
		}
		gaps := blank.FindAllStringSubmatch(it.Text, -1)
		if len(gaps) != len(it.Questions) {
			return fmt.Errorf("the text has %d gaps for %d questions", len(gaps), len(it.Questions))
		}
		for i, q := range it.Questions {
			if gaps[i][1] != strconv.Itoa(i+1) || q.ID != fmt.Sprintf("%s-q%d", it.ID, i+1) {
				return fmt.Errorf("gap %d: numbered in order, its question %s-q%d", i+1, it.ID, i+1)
			}
			if err := checkChoice(q.Options, q.Answer, q.Explain, 4); err != nil {
				return fmt.Errorf("gap %d: %w", i+1, err)
			}
		}
	default:
		return fmt.Errorf("unknown type %q", it.Type)
	}
	return nil
}

func checkChoice(options []string, answer int, explain string, exactly int) error {
	if exactly > 0 && len(options) != exactly {
		return fmt.Errorf("has %d options, wants %d", len(options), exactly)
	}
	if len(options) < 2 {
		return fmt.Errorf("needs options")
	}
	seen := map[string]bool{}
	for _, o := range options {
		key := strings.ToLower(strings.TrimSpace(o))
		if key == "" || seen[key] {
			return fmt.Errorf("options are distinct and not empty")
		}
		seen[key] = true
	}
	if answer < 0 || answer >= len(options) {
		return fmt.Errorf("the answer is not one of the options")
	}
	if !vietnam.MatchString(strings.ToLower(explain)) {
		return fmt.Errorf("the explanation is in Vietnamese")
	}
	return nil
}

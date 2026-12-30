// Package cases is Thám tử: short mysteries to read. One suspect says
// something that one of the clues shows cannot be so; the learner picks both.
package cases

import (
	_ "embed"
	"encoding/json"

	"github.com/shadowline/server/internal/arena"
)

//go:embed cases.json
var raw []byte

// Tries is how many accusations a case takes: right at the first is three
// stars, one fewer for each miss.
const Tries = 3

// Text is a sentence in English and what it means in Vietnamese.
type Text struct {
	En string `json:"en"`
	Vi string `json:"vi,omitempty"`
}

// Suspect is one of the people asked, drawn as one of the Arena's characters.
type Suspect struct {
	Character string `json:"character"`
	Name      string `json:"name"`
	Role      Text   `json:"role"`
	Lines     []Text `json:"lines"`
}

// Accusation is a suspect's line, and the clue it does not fit, by place.
type Accusation struct {
	Suspect int `json:"suspect"`
	Line    int `json:"line"`
	Clue    int `json:"clue"`
}

// Word is a word of the case worth knowing.
type Word struct {
	Word      string `json:"word"`
	MeaningVi string `json:"meaningVi"`
}

// Case is a whole mystery, its answer included.
type Case struct {
	ID    string `json:"id"`
	Level string `json:"level"`
	// Stage is the Arena stage it is set in.
	Stage    string     `json:"stage"`
	Title    Text       `json:"title"`
	Scene    []Text     `json:"scene"`
	Suspects []Suspect  `json:"suspects"`
	Clues    []Text     `json:"clues"`
	Answer   Accusation `json:"answer"`
	Why      Text       `json:"why"`
	Words    []Word     `json:"words"`
}

// All is every case, easiest first.
var All = load()

func load() []Case {
	var out []Case
	if err := json.Unmarshal(raw, &out); err != nil {
		panic("cases.json: " + err.Error())
	}
	return out
}

// ByID is a case, or false.
func ByID(id string) (Case, bool) {
	for _, c := range All {
		if c.ID == id {
			return c, true
		}
	}
	return Case{}, false
}

// Fits is whether an accusation names a line and a clue the case has.
func (c Case) Fits(a Accusation) bool {
	return a.Suspect >= 0 && a.Suspect < len(c.Suspects) &&
		a.Line >= 0 && a.Line < len(c.Suspects[a.Suspect].Lines) &&
		a.Clue >= 0 && a.Clue < len(c.Clues)
}

// Look is the character a suspect is drawn as.
func (s Suspect) Look() (arena.Character, bool) {
	for _, c := range arena.Characters {
		if c.ID == s.Character {
			return c, true
		}
	}
	return arena.Character{}, false
}

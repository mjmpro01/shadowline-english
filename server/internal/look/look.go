// Package look is Nhìn là hiểu: lessons of actions understood from moving
// pictures, with no translation, and a story told with them. The app draws the
// pictures (lib/lookActions.tsx); what is said about them is here.
package look

import (
	_ "embed"
	"encoding/json"
	"slices"

	"github.com/shadowline/server/internal/cases"
)

//go:embed units.json
var raw []byte

// Text is a title in English and in Vietnamese.
type Text = cases.Text

// Picture is somebody doing something.
type Picture struct {
	Who  string `json:"who"`
	Verb string `json:"verb"`
	// Object is one of the verb's, "" where it has only one thing to say.
	Object string `json:"object"`
}

// Verb is an action, and what it can be done to: each object as it is said
// after the verb, where {poss} is his or her, and {to} the other person.
type Verb struct {
	ID      string            `json:"id"`
	Base    string            `json:"base"`
	Ing     string            `json:"ing"`
	Vi      string            `json:"vi"`
	Objects map[string]string `json:"objects"`
}

// Ask is a question on the story, answered with a picture.
type Ask struct {
	Q     string  `json:"q"`
	Right Picture `json:"right"`
	Wrong Picture `json:"wrong"`
}

// Line is a picture of the story and what is said with it.
type Line struct {
	Picture Picture `json:"picture"`
	Text    string  `json:"text"`
	Ask     *Ask    `json:"ask,omitempty"`
}

// Unit is one lesson.
type Unit struct {
	ID    string  `json:"id"`
	Level string  `json:"level"`
	Title Text    `json:"title"`
	Cover Picture `json:"cover"`
	Verbs []Verb  `json:"verbs"`
	Story []Line  `json:"story"`
}

// All is every lesson, in the order they build on each other.
var All = load()

func load() []Unit {
	var out []Unit
	if err := json.Unmarshal(raw, &out); err != nil {
		panic("units.json: " + err.Error())
	}
	return out
}

// Practice is questions on the lessons done, always other ones: a lesson of its
// own with nothing new and no story.
const Practice = "practice"

// Index is where a lesson is in All, or -1.
func Index(id string) int {
	return slices.IndexFunc(All, func(u Unit) bool { return u.ID == id })
}

// Verb is one of a lesson's, or nil.
func (u Unit) Verb(id string) *Verb {
	for i := range u.Verbs {
		if u.Verbs[i].ID == id {
			return &u.Verbs[i]
		}
	}
	return nil
}

// Told is the first line of the stories that tells of an action.
func Told(verb string) string {
	for _, u := range All {
		for _, l := range u.Story {
			if l.Picture.Verb == verb {
				return l.Text
			}
		}
	}
	return ""
}

// Stars is what a lesson with so many questions missed is worth.
func Stars(slips int) int {
	switch {
	case slips <= 1:
		return 3
	case slips <= 4:
		return 2
	}
	return 1
}

// Package escape is Thoát khỏi phòng: rooms to get out of by reading. What is
// in a room says how its locks open, and each one opened shows more, until
// the door.
package escape

import (
	_ "embed"
	"encoding/json"
	"strings"
	"unicode"

	"github.com/shadowline/server/internal/cases"
)

//go:embed rooms.json
var raw []byte

// Door is the lock that ends every room.
const Door = "door"

// Hints is how many a lock has: where to look, then the answer and why.
const Hints = 2

// Text is a sentence in English and what it means in Vietnamese.
type Text = cases.Text

// Lock is what keeps a thing closed.
type Lock struct {
	// Kind is digits, word, or pick (one of the Options).
	Kind    string   `json:"kind"`
	Ask     Text     `json:"ask"`
	Answer  string   `json:"answer"`
	Options []string `json:"options,omitempty"`
	Hint    Text     `json:"hint"`
	// Why has the answer in it.
	Why Text `json:"why"`
}

// Thing is something in the room to look at.
type Thing struct {
	ID   string `json:"id"`
	Icon string `json:"icon"`
	Name Text   `json:"name"`
	Text []Text `json:"text"`
	// After is the lock it is behind, if any.
	After string `json:"after,omitempty"`
	Lock  *Lock  `json:"lock,omitempty"`
}

// Room is a whole room, its answers included.
type Room struct {
	ID     string       `json:"id"`
	Level  string       `json:"level"`
	Icon   string       `json:"icon"`
	Title  Text         `json:"title"`
	Scene  []Text       `json:"scene"`
	Words  []cases.Word `json:"words"`
	Things []Thing      `json:"things"`
}

// All is every room, easiest first.
var All = load()

func load() []Room {
	var out []Room
	if err := json.Unmarshal(raw, &out); err != nil {
		panic("rooms.json: " + err.Error())
	}
	return out
}

// ByID is a room, or false.
func ByID(id string) (Room, bool) {
	for _, r := range All {
		if r.ID == id {
			return r, true
		}
	}
	return Room{}, false
}

// Lock is the lock on a thing that can be reached with those opened, or nil.
func (r Room) Lock(id string, opened []string) *Lock {
	for _, t := range r.Seen(opened) {
		if t.ID == id {
			return t.Lock
		}
	}
	return nil
}

// Seen is what can be looked at once those locks are open.
func (r Room) Seen(opened []string) []Thing {
	open := map[string]bool{"": true}
	for _, id := range opened {
		open[id] = true
	}
	var out []Thing
	for _, t := range r.Things {
		if open[t.After] {
			out = append(out, t)
		}
	}
	return out
}

// Opens is whether an answer opens the lock, however it is spaced or cased.
func (l Lock) Opens(answer string) bool { return plain(answer) == plain(l.Answer) }

func plain(s string) string {
	return strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			return unicode.ToLower(r)
		}
		return -1
	}, s)
}

// Stars is how well a room was left: slips are wrong answers and hints.
func Stars(slips int) int {
	switch {
	case slips <= 1:
		return 3
	case slips <= 4:
		return 2
	}
	return 1
}

package autocut

import (
	"strings"
	"testing"

	"github.com/shadowline/server/internal/store"
)

// say makes a transcript of words a third of a second each, with a second's
// pause wherever a line of the script ends ("/").
func say(text string) []store.Word {
	var out []store.Word
	at := 0.5
	for _, part := range strings.Split(text, "/") {
		for _, w := range strings.Fields(part) {
			out = append(out, store.Word{Start: at, End: at + 0.3, Text: w, IPA: "x"})
			at += 0.35
		}
		at += 1
	}
	return out
}

const cafe = `Jake: Hi there! What can I get for you? | Chào bạn! Bạn muốn uống gì?
Linh: Can I have an iced latte, please? | Cho mình một ly latte đá nhé.

# a note for whoever edits it
Jake: Great. That's four dollars fifty. | Vâng. Tổng cộng bốn đô năm mươi.
Linh: It's Minh. M-I-N-H.`

func TestAScriptIsReadALineARow(t *testing.T) {
	got := ParseScript(cafe)
	if len(got) != 4 {
		t.Fatalf("%d lines: %+v", len(got), got)
	}
	if got[0].Speaker != "Jake" || got[0].Text != "Hi there! What can I get for you?" || got[0].Vi != "Chào bạn! Bạn muốn uống gì?" {
		t.Fatalf("first line: %+v", got[0])
	}
	if got[3].Vi != "" || got[3].Text != "It's Minh. M-I-N-H." {
		t.Fatalf("a line with no translation: %+v", got[3])
	}
	plain := ParseScript("Good morning, everyone.\nSorry: I'm late again, I know it.")
	if plain[0].Speaker != "" || plain[0].Text != "Good morning, everyone." {
		t.Fatalf("no speaker: %+v", plain[0])
	}
	if plain[1].Speaker != "Sorry" {
		t.Fatalf("a short word before a colon reads as a speaker: %+v", plain[1])
	}
}

func TestAScriptSaidAsWrittenIsALineAClipInItsOwnWords(t *testing.T) {
	script := ParseScript(cafe)
	heard := say("Hi there! What can I get for you? / Can I have an iced latte, please? / Great. That's $4.50. / It's Minh, M-I-N-H.")
	lines, match := FromScript(script, heard, 0)
	if !match.OK() {
		t.Fatalf("not a match: %s", match.Drift())
	}
	if len(lines) != 4 {
		t.Fatalf("%d lines", len(lines))
	}
	if lines[1].Text != "Can I have an iced latte, please?" || lines[1].Vi != "Cho mình một ly latte đá nhé." {
		t.Fatalf("the script's words: %+v", lines[1])
	}
	for i := 1; i < len(lines); i++ {
		if lines[i].Start < lines[i-1].End || lines[i].End <= lines[i].Start {
			t.Fatalf("lines overlap or are empty: %+v", lines)
		}
	}
	if lines[0].Start != 0.35 || lines[0].IPA == "" {
		t.Fatalf("the first line starts a breath before its first word: %+v", lines[0])
	}
}

func TestASwallowedWordIsForgivenAChangedLineIsNot(t *testing.T) {
	script := ParseScript(cafe)
	// "please" dropped: still the line.
	_, match := FromScript(script, say("Hi there! What can I get for you? / Can I have an iced latte? / Great. That's four dollars fifty. / It's Minh. Minh."), 0)
	if !match.OK() {
		t.Fatalf("one word dropped: %s", match.Drift())
	}
	// The second line said as something else.
	_, match = FromScript(script, say("Hi there! What can I get for you? / I would like a cold drink. / Great. That's four dollars fifty. / It's Minh, M-I-N-H."), 0)
	if match.OK() {
		t.Fatal("a changed line passed")
	}
	if d := match.Drift(); !strings.Contains(d, `line 2 heard`) || !strings.Contains(d, "iced latte") {
		t.Fatalf("the note: %s", d)
	}
}

func TestTheShortFormsOfSpeechAndNumbersMatch(t *testing.T) {
	cases := []struct{ script, heard string }{
		{"It is five o'clock.", "It's 5 o'clock."},
		{"We are going to be late.", "We're gonna be late."},
		{"Room three oh five, please.", "Room 305, please."},
		{"It's twenty-five dollars.", "It's 25 dollars."},
		{"Do you have Wi-Fi here?", "Do you have WiFi here?"},
	}
	for _, c := range cases {
		_, match := FromScript(ParseScript(c.script), say(c.heard), 0)
		if match.Share < 1 {
			t.Errorf("%q heard as %q: %.2f", c.script, c.heard, match.Share)
		}
	}
}

func TestNothingHeardIsNoMatch(t *testing.T) {
	lines, match := FromScript(ParseScript(cafe), nil, 0)
	if match.OK() || len(lines) != 0 || match.Share != 0 {
		t.Fatalf("silence: %+v %+v", lines, match)
	}
	if _, match := FromScript(nil, say("hello there"), 0); match.OK() {
		t.Fatal("an empty script matched")
	}
}

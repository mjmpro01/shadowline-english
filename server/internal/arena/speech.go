package arena

import (
	"math"
	"regexp"
	"strings"
	"time"
)

// Voice duels: a word or a sentence is said aloud, the browser writes down what
// it heard, and how much of the line was in it is how hard the answer hits.

const (
	// SayPass is the share of a line's words that has to be heard for the
	// answer to land at all.
	SayPass = 0.6
	// SayExtra is the time added for saying a line, and for the browser to
	// make it out.
	SayExtra = 10
	// A sentence to say is this many words; a word on its own at least
	// SayLetters long, as browsers mishear shorter ones.
	SayWordsMin, SayWordsMax = 3, 9
	SayLetters               = 4
)

// SaidWord is one word of the line, and whether it was heard.
type SaidWord struct {
	Word  string `json:"word"`
	Heard bool   `json:"heard"`
}

// written is the ways a browser may write what is said differently from the
// line: each comes to the same words.
var written = map[string]string{
	"can't": "can not", "cannot": "can not", "won't": "will not", "ok": "okay", "tv": "television", "gonna": "going to",
	"it's": "it is", "that's": "that is", "what's": "what is", "he's": "he is", "she's": "she is", "there's": "there is",
	"where's": "where is", "who's": "who is", "here's": "here is", "how's": "how is", "let's": "let us",
	"zero": "0", "one": "1", "two": "2", "three": "3", "four": "4", "five": "5", "six": "6", "seven": "7", "eight": "8",
	"nine": "9", "ten": "10", "eleven": "11", "twelve": "12", "fifteen": "15", "twenty": "20", "thirty": "30", "fifty": "50",
	"mr": "mister", "mrs": "missus", "dr": "doctor",
}

var endings = []struct{ short, long string }{{"n't", " not"}, {"'m", " am"}, {"'re", " are"}, {"'ll", " will"}, {"'ve", " have"}}

var notSaid = regexp.MustCompile(`[^\p{L}\p{N}']+`)

// SaidWords is text as the plain words it is said as.
func SaidWords(text string) []string {
	text = strings.ToLower(strings.ReplaceAll(text, "’", "'"))
	var out []string
	for _, w := range strings.Fields(notSaid.ReplaceAllString(text, " ")) {
		w = strings.Trim(w, "'")
		if w == "" {
			continue
		}
		if long, ok := written[w]; ok {
			out = append(out, strings.Fields(long)...)
			continue
		}
		for _, e := range endings {
			if stem, ok := strings.CutSuffix(w, e.short); ok && stem != "" {
				w = stem + e.long
				break
			}
		}
		out = append(out, strings.Fields(w)...)
	}
	return out
}

// Heard is a line's words, each heard in what was said or not, in order, and
// the share that were. same says two different spellings sound alike.
func Heard(line, said string, same func(a, b string) bool) ([]SaidWord, float64) {
	var units []string
	var of []int // the line's word each unit belongs to
	out := []SaidWord{}
	for _, w := range strings.Fields(line) {
		parts := SaidWords(w)
		if len(parts) == 0 {
			continue
		}
		out = append(out, SaidWord{Word: w, Heard: true})
		for _, p := range parts {
			units, of = append(units, p), append(of, len(out)-1)
		}
	}
	got := SaidWords(said)
	got = got[:min(len(got), 60)] // a line is nine words: more than this is noise
	match := func(i, j int) bool { return units[i] == got[j] || (same != nil && same(units[i], got[j])) }
	// The longest run of the line's words found in order in what was said.
	most := make([][]int, len(units)+1)
	for i := range most {
		most[i] = make([]int, len(got)+1)
	}
	for i := len(units) - 1; i >= 0; i-- {
		for j := len(got) - 1; j >= 0; j-- {
			most[i][j] = max(most[i+1][j], most[i][j+1])
			if match(i, j) {
				most[i][j] = max(most[i][j], 1+most[i+1][j+1])
			}
		}
	}
	for i, j := 0, 0; i < len(units); {
		switch {
		case j < len(got) && match(i, j) && most[i][j] == 1+most[i+1][j+1]:
			i, j = i+1, j+1
		case j < len(got) && most[i][j] == most[i][j+1]:
			j++
		default:
			out[of[i]].Heard = false
			i++
		}
	}
	if len(out) == 0 {
		return out, 0
	}
	n := 0
	for _, w := range out {
		if w.Heard {
			n++
		}
	}
	return out, float64(n) / float64(len(out))
}

// SayElapsed stands in for the time a spoken answer took: how well it was said
// decides the blow, not how quickly the browser made it out. Every word heard
// is an answer at once; a bare pass, one at the buzzer.
func SayElapsed(share float64, allowed time.Duration) time.Duration {
	s := math.Min(1, math.Max(0, (1-share)/(1-SayPass)))
	return time.Duration(s * float64(allowed))
}

// sayable is whether a sentence is short enough to say in a turn, with no
// figures in it, which can be read in more than one way.
func sayable(sentence string) bool {
	n := len(strings.Fields(sentence))
	return n >= SayWordsMin && n <= SayWordsMax && !strings.ContainsAny(sentence, "0123456789$%")
}

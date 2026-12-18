package autocut

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"unicode"

	"github.com/shadowline/server/internal/store"
)

// A recording made from a script (a dialogue generated as a video, say) is
// cut a line of the script each, with the script's own words as the captions:
// the transcriber is used only to find where each line is said, and to check
// that it was said. A generated voice drops or changes a word now and then,
// and a learner shadowing the transcriber's guess at it would learn the guess.

const (
	// ScriptMatch is the share of the script's words that must be heard for
	// its clips to be cut from it.
	ScriptMatch = 0.85
	// LineMatch is the share each line must reach on its own: a line mostly
	// not said is a line the video does not have.
	LineMatch = 0.6
)

// ScriptLine is one spoken line of a script.
type ScriptLine struct {
	Speaker string
	Text    string
	Vi      string
}

// speakerPrefix is a "Name:" at the start of a line: a few words, no stop of a
// sentence in them.
var speakerPrefix = regexp.MustCompile(`^([^:|.?!]{1,30}):\s+`)

// ParseScript reads a script a line a row: "Speaker: English | Vietnamese",
// where the speaker and the translation are both optional. Blank lines and
// lines starting with # are skipped.
func ParseScript(text string) []ScriptLine {
	var out []ScriptLine
	for _, row := range strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n") {
		row = strings.TrimSpace(strings.TrimPrefix(row, "\uFEFF"))
		if row == "" || strings.HasPrefix(row, "#") {
			continue
		}
		var line ScriptLine
		if m := speakerPrefix.FindStringSubmatch(row); m != nil && len(strings.Fields(m[1])) <= 3 {
			line.Speaker = strings.TrimSpace(m[1])
			row = row[len(m[0]):]
		}
		if en, vi, ok := strings.Cut(row, "|"); ok {
			row, line.Vi = en, strings.TrimSpace(vi)
		}
		line.Text = strings.Join(strings.Fields(row), " ")
		if len(tokens(line.Text)) > 0 {
			out = append(out, line)
		}
	}
	return out
}

// LineScore says how much of one line of the script was heard.
type LineScore struct {
	Index int     // from 1
	Text  string  // the script's line
	Share float64 // of its words heard, 0–1
}

// Match is how well a recording follows its script.
type Match struct {
	Share float64 // of all the script's words heard
	Lines []LineScore
}

// OK is whether the recording follows the script closely enough to be cut
// from it.
func (m Match) OK() bool {
	if len(m.Lines) == 0 || m.Share < ScriptMatch {
		return false
	}
	for _, l := range m.Lines {
		if l.Share < LineMatch {
			return false
		}
	}
	return true
}

// Drift is the lines that were not said as written, worst first, for a note
// saying what to make again.
func (m Match) Drift() string {
	var parts []string
	for _, l := range m.Lines {
		if l.Share < LineMatch {
			parts = append(parts, fmt.Sprintf("line %d heard %d%%: %q", l.Index, int(l.Share*100+0.5), l.Text))
		}
	}
	if len(parts) == 0 {
		for _, l := range m.Lines {
			if l.Share < 1 {
				parts = append(parts, fmt.Sprintf("line %d heard %d%%: %q", l.Index, int(l.Share*100+0.5), l.Text))
			}
		}
	}
	return fmt.Sprintf("the speech follows the script for %d%% of its words (%d%% needed, and %d%% of each line). %s",
		int(m.Share*100+0.5), int(ScriptMatch*100), int(LineMatch*100), strings.Join(parts, "; "))
}

// FromScript places each line of a script in the recording from the words
// the transcriber heard, and says how closely the recording follows it. The
// lines are only worth publishing when the match is OK. duration is the
// recording's length, to keep the last tail inside it; 0 when not known.
func FromScript(script []ScriptLine, words []store.Word, duration float64) ([]Line, Match) {
	said := make([]store.Word, 0, len(words))
	for _, w := range words {
		if strings.TrimSpace(w.Text) != "" && w.End > w.Start {
			said = append(said, w)
		}
	}

	// Both sides as comparable words, each remembering where it came from.
	var want []string
	var wantLine []int
	for i, l := range script {
		for _, t := range tokens(l.Text) {
			want = append(want, t)
			wantLine = append(wantLine, i)
		}
	}
	var heard []string
	var heardWord []int
	for i, w := range said {
		for _, t := range tokens(w.Text) {
			heard = append(heard, t)
			heardWord = append(heardWord, i)
		}
	}

	// The most words matched in order: a longest common subsequence, with the
	// transcriber's slack on what counts as the same word.
	n, m := len(want), len(heard)
	best := make([][]int32, n+1)
	for i := range best {
		best[i] = make([]int32, m+1)
	}
	for i := n - 1; i >= 0; i-- {
		for j := m - 1; j >= 0; j-- {
			switch {
			case same(want[i], heard[j]):
				best[i][j] = best[i+1][j+1] + 1
			case best[i+1][j] >= best[i][j+1]:
				best[i][j] = best[i+1][j]
			default:
				best[i][j] = best[i][j+1]
			}
		}
	}
	matched := make([]int, n) // the heard word each script word matched, or -1
	for i := range matched {
		matched[i] = -1
	}
	for i, j := 0, 0; i < n && j < m; {
		switch {
		case same(want[i], heard[j]) && best[i][j] == best[i+1][j+1]+1:
			matched[i] = heardWord[j]
			i++
			j++
		case best[i+1][j] >= best[i][j+1]:
			i++
		default:
			j++
		}
	}

	type span struct {
		first, last int // heard words, -1 when none
		got, of     int
	}
	spans := make([]span, len(script))
	for i := range spans {
		spans[i] = span{first: -1, last: -1}
	}
	got := 0
	for i, line := range wantLine {
		s := &spans[line]
		s.of++
		if w := matched[i]; w >= 0 {
			s.got++
			got++
			if s.first < 0 || w < s.first {
				s.first = w
			}
			if w > s.last {
				s.last = w
			}
		}
	}

	match := Match{Lines: make([]LineScore, len(script))}
	if n > 0 {
		match.Share = float64(got) / float64(n)
	}
	for i, l := range script {
		share := 0.0
		if spans[i].of > 0 {
			share = float64(spans[i].got) / float64(spans[i].of)
		}
		match.Lines[i] = LineScore{Index: i + 1, Text: l.Text, Share: share}
	}

	out := make([]Line, 0, len(script))
	for i, l := range script {
		s := spans[i]
		if s.first < 0 {
			continue
		}
		start := said[s.first].Start - Lead
		end := said[s.last].End + Tail
		// Up to the next placed line's first word, never into it.
		for k := i + 1; k < len(script); k++ {
			if spans[k].first >= 0 {
				if next := said[spans[k].first].Start; end > next {
					end = next
				}
				break
			}
		}
		if duration > 0 && end > duration {
			end = duration
		}
		if n := len(out); n > 0 && start < out[n-1].End {
			start = out[n-1].End
		}
		if start < 0 {
			start = 0
		}
		out = append(out, Line{
			Start: round(start), End: round(end), Text: l.Text, Vi: l.Vi, Speaker: l.Speaker,
			IPA: ipaOf(said[s.first : s.last+1]),
		})
	}
	return out, match
}

// tokens is a line as the words compared: lower case, no punctuation, the
// short forms of speech spelled out ("it's" is "it is"), numbers in words, and
// a word spelled out letter by letter ("M-I-N-H") or hyphenated ("Wi-Fi") as
// the one word it is. The worker's rules (scoring/shadowline/words.py), so
// what is checked here is what a take is checked against.
func tokens(text string) []string {
	text = strings.ToLower(strings.ReplaceAll(text, "’", "'"))
	// A hyphen inside a word joins it ("wi-fi", "m-i-n-h"), except between
	// number words, which the transcriber writes apart or as digits.
	var b strings.Builder
	rs := []rune(text)
	for i, r := range rs {
		if r == '-' && i > 0 && i+1 < len(rs) && unicode.IsLetter(rs[i-1]) && unicode.IsLetter(rs[i+1]) {
			if !numberWordEnds(rs[:i]) {
				continue
			}
			b.WriteRune(' ')
			continue
		}
		if unicode.IsLetter(r) || unicode.IsDigit(r) || r == '\'' {
			b.WriteRune(r)
		} else {
			b.WriteRune(' ')
		}
	}
	var out []string
	for _, t := range strings.Fields(b.String()) {
		t = strings.Trim(t, "'")
		if t == "" {
			continue
		}
		out = append(out, longForm(t)...)
	}
	return out
}

// numberWordEnds is whether the letters before a hyphen end a number word, as
// in "twenty-five".
func numberWordEnds(before []rune) bool {
	end := len(before)
	start := end
	for start > 0 && unicode.IsLetter(before[start-1]) {
		start--
	}
	switch string(before[start:end]) {
	case "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety":
		return true
	}
	return false
}

var whole = map[string][]string{
	"gonna": {"going", "to"}, "wanna": {"want", "to"}, "gotta": {"got", "to"},
	"kinda": {"kind", "of"}, "lemme": {"let", "me"}, "gimme": {"give", "me"},
	"cause": {"because"}, "cos": {"because"}, "cuz": {"because"}, "ok": {"okay"},
	"can't": {"can", "not"}, "cannot": {"can", "not"}, "won't": {"will", "not"},
	"ain't": {"is", "not"}, "let's": {"let", "us"},
}

var isHosts = map[string]bool{
	"it": true, "he": true, "she": true, "that": true, "what": true, "there": true,
	"here": true, "where": true, "who": true, "how": true, "this": true, "when": true,
	"why": true, "everything": true, "nothing": true, "something": true, "everyone": true,
}

var suffixes = []struct {
	end  string
	rest string
}{{"n't", "not"}, {"'m", "am"}, {"'re", "are"}, {"'ve", "have"}, {"'ll", "will"}, {"'d", "would"}}

func longForm(t string) []string {
	if n, err := strconv.Atoi(t); err == nil {
		return numberWords(n, t)
	}
	if w, ok := whole[t]; ok {
		return w
	}
	if strings.HasSuffix(t, "'s") && isHosts[t[:len(t)-2]] {
		return []string{t[:len(t)-2], "is"}
	}
	for _, s := range suffixes {
		if strings.HasSuffix(t, s.end) && len(t) > len(s.end) {
			return []string{t[:len(t)-len(s.end)], s.rest}
		}
	}
	return []string{t}
}

var ones = []string{"zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
	"ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"}
var tens = []string{"", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"}

// numberWords is a number as it is said. A transcriber writes "$4.50", "2:15"
// and "room 520" for "four dollars fifty", "two fifteen" and "five twenty":
// three digits are read in pairs after the first ("five twenty", "three oh
// five"), the way rooms, times and prices are said, and the other way of
// saying it is left to the line's slack.
func numberWords(n int, digits string) []string {
	switch {
	case n < 20:
		if len(digits) == 2 && digits[0] == '0' {
			return []string{"oh", ones[n]}
		}
		return []string{ones[n]}
	case n < 100:
		if n%10 == 0 {
			return []string{tens[n/10]}
		}
		return []string{tens[n/10], ones[n%10]}
	case n < 1000:
		rest := fmt.Sprintf("%02d", n%100)
		if n%100 == 0 {
			return []string{ones[n/100], "hundred"}
		}
		return append([]string{ones[n/100]}, numberWords(n%100, rest)...)
	}
	return []string{digits}
}

// same is whether a heard word is the expected one, allowing for the
// transcriber: a letter's slack on long words, two on very long ones, none on
// short ones, where a letter is most of the word.
func same(want, heard string) bool {
	if want == heard {
		return true
	}
	if (want == "would" && heard == "had") || (want == "had" && heard == "would") ||
		(want == "is" && heard == "has") || (want == "has" && heard == "is") {
		return true
	}
	shorter := min(len(want), len(heard))
	if shorter < 4 {
		return false
	}
	allowed := 1
	if shorter >= 8 {
		allowed = 2
	}
	d := len(want) - len(heard)
	if d < 0 {
		d = -d
	}
	return d <= allowed && edits(want, heard) <= allowed
}

func edits(a, b string) int {
	prev := make([]int, len(b)+1)
	for j := range prev {
		prev[j] = j
	}
	for i := 1; i <= len(a); i++ {
		cur := make([]int, len(b)+1)
		cur[0] = i
		for j := 1; j <= len(b); j++ {
			cost := 1
			if a[i-1] == b[j-1] {
				cost = 0
			}
			cur[j] = min(prev[j]+1, cur[j-1]+1, prev[j-1]+cost)
		}
		prev = cur
	}
	return prev[len(b)]
}

// ScriptMeta is what a script's header says about the dialogue it is:
// optional "# level: A1", "# situation: …" and "# phrases: a · b" rows.
type ScriptMeta struct {
	Level     string
	Situation string
	Phrases   []string
}

// ParseScriptMeta reads a script's header rows; any other "#" row is a comment.
func ParseScriptMeta(text string) ScriptMeta {
	var m ScriptMeta
	for _, row := range strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n") {
		row = strings.TrimSpace(strings.TrimPrefix(row, "\uFEFF"))
		if !strings.HasPrefix(row, "#") {
			continue
		}
		key, value, ok := strings.Cut(strings.TrimSpace(strings.TrimPrefix(row, "#")), ":")
		if !ok {
			continue
		}
		value = strings.TrimSpace(value)
		switch strings.ToLower(strings.TrimSpace(key)) {
		case "level":
			m.Level = strings.ToUpper(value)
		case "situation":
			m.Situation = value
		case "phrases":
			for _, p := range strings.FieldsFunc(value, func(r rune) bool { return r == '·' || r == ';' }) {
				if p = strings.TrimSpace(p); p != "" {
					m.Phrases = append(m.Phrases, p)
				}
			}
		}
	}
	return m
}

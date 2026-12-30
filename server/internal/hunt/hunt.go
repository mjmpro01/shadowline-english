// Package hunt is the sentences of Săn lỗi sai: each with one wrong word, what
// it should be, and why.
package hunt

import (
	_ "embed"
	"fmt"
	"strings"
)

//go:embed lines.tsv
var raw string

// Line is a sentence with one wrong word.
type Line struct {
	ID    string `json:"id"`
	Level string `json:"-"`
	// Words is the sentence as shown, and At the place of the wrong one.
	Words []string `json:"words"`
	At    int      `json:"at"`
	// Right is what belongs there, with the wrong one's punctuation.
	Right string `json:"right"`
	Why   string `json:"why"`
	// Prompt is the sentence with a gap, and Options what could fill it, the
	// second of them right: how a missed one is asked again.
	Prompt  string   `json:"-"`
	Options []string `json:"-"`
}

// Lines is every sentence, by id, and ByLevel their ids.
var Lines, ByLevel = load(raw)

func load(raw string) (map[string]Line, map[string][]string) {
	lines, byLevel := map[string]Line{}, map[string][]string{}
	for n, row := range strings.Split(raw, "\n") {
		if row == "" || strings.HasPrefix(row, "#") {
			continue
		}
		l, err := parse(row)
		if err != nil {
			panic(fmt.Sprintf("lines.tsv:%d: %v", n+1, err))
		}
		l.ID = fmt.Sprintf("%s-%02d", strings.ToLower(l.Level), len(byLevel[l.Level])+1)
		lines[l.ID] = l
		byLevel[l.Level] = append(byLevel[l.Level], l.ID)
	}
	return lines, byLevel
}

func parse(row string) (Line, error) {
	f := strings.Split(row, "\t")
	if len(f) != 3 {
		return Line{}, fmt.Errorf("%d columns, want 3", len(f))
	}
	before, rest, ok := strings.Cut(f[1], "[")
	inside, after, ok2 := strings.Cut(rest, "]")
	options := strings.Split(inside, "|")
	if !ok || !ok2 || len(options) != 3 || strings.Contains(options[0], " ") {
		return Line{}, fmt.Errorf("want one [wrong|right|other] in %q", f[1])
	}
	mark := ""
	if after != "" && after[0] != ' ' {
		mark, _, _ = strings.Cut(after, " ")
	}
	return Line{
		Level: f[0], Why: f[2],
		Words: strings.Fields(before + options[0] + after), At: len(strings.Fields(before)),
		Right:  options[1] + mark,
		Prompt: before + "___" + after, Options: options,
	}, nil
}

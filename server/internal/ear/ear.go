// Package ear is the words of Tai thính: sets of two or three that are easily
// heard as each other, and what tells them apart.
package ear

import (
	_ "embed"
	"fmt"
	"math/rand"
	"slices"
	"strings"
)

//go:embed sounds.tsv
var raw string

// Word is one of a set.
type Word struct {
	Word      string `json:"word"`
	IPA       string `json:"ipa"`
	MeaningVi string `json:"meaningVi"`
}

// Set is words easily heard as each other.
type Set struct {
	// ID is its words, joined.
	ID    string
	Level string
	Words []Word
	// Why is how their sounds are told apart, in Vietnamese.
	Why string
}

// Question is a word said, and the ones it could be.
type Question struct {
	ID      string `json:"id"`
	Word    string `json:"word"`
	Options []Word `json:"options"`
	Why     string `json:"why"`
}

// Sets is every set by id, and ByLevel their ids.
var Sets, ByLevel = load(raw)

func load(raw string) (map[string]Set, map[string][]string) {
	sets, byLevel, tips := map[string]Set{}, map[string][]string{}, map[string]string{}
	for n, row := range strings.Split(raw, "\n") {
		if row == "" || strings.HasPrefix(row, "#") {
			continue
		}
		if name, tip, ok := strings.Cut(row, "\t"); ok && strings.HasPrefix(name, "@") {
			tips[name[1:]] = tip
			continue
		}
		s, err := parse(row, tips)
		if err == nil && sets[s.ID].ID != "" {
			err = fmt.Errorf("%s is there twice", s.ID)
		}
		if err != nil {
			panic(fmt.Sprintf("sounds.tsv:%d: %v", n+1, err))
		}
		sets[s.ID] = s
		byLevel[s.Level] = append(byLevel[s.Level], s.ID)
	}
	return sets, byLevel
}

func parse(row string, tips map[string]string) (Set, error) {
	f := strings.Split(row, "\t")
	if len(f) != 3 {
		return Set{}, fmt.Errorf("%d columns, want 3", len(f))
	}
	s := Set{Level: f[0]}
	var why, words []string
	for _, name := range strings.Split(f[1], ",") {
		if tips[name] == "" {
			return s, fmt.Errorf("no tip %q", name)
		}
		why = append(why, tips[name])
	}
	for _, w := range strings.Split(f[2], "|") {
		p := strings.Split(w, "=")
		if len(p) != 3 {
			return s, fmt.Errorf("want word=ipa=meaning, not %q", w)
		}
		s.Words = append(s.Words, Word{Word: p[0], IPA: p[1], MeaningVi: p[2]})
		words = append(words, p[0])
	}
	s.ID, s.Why = strings.Join(words, "-"), strings.Join(why, " ")
	return s, nil
}

// Find is the question an id names: a set and which of its words is said.
func Find(id string) (Question, bool) {
	set, word, _ := strings.Cut(id, ":")
	s := Sets[set]
	if !slices.ContainsFunc(s.Words, func(w Word) bool { return w.Word == word }) {
		return Question{}, false
	}
	return Question{ID: id, Word: word, Options: slices.Clone(s.Words), Why: s.Why}, true
}

// Round is n questions: those asked for, then ones of the level, no set again
// until all have been in.
func Round(level string, n int, asked []string, r *rand.Rand) []Question {
	ids := slices.Clone(asked)
	for pass := 0; pass < 3 && len(ids) < n; pass++ {
		for _, i := range r.Perm(len(ByLevel[level])) {
			s := Sets[ByLevel[level][i]]
			// Any of its words that has not been said, so that hearing one
			// does not give the other away.
			var left []string
			for _, w := range s.Words {
				if id := s.ID + ":" + w.Word; !slices.Contains(ids, id) {
					left = append(left, id)
				}
			}
			if len(left) > 0 && len(ids) < n {
				ids = append(ids, left[r.Intn(len(left))])
			}
		}
	}
	out := make([]Question, 0, len(ids))
	for _, id := range ids {
		q, _ := Find(id)
		r.Shuffle(len(q.Options), func(a, b int) { q.Options[a], q.Options[b] = q.Options[b], q.Options[a] })
		out = append(out, q)
	}
	return out
}

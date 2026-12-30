package cases

import (
	"slices"
	"strings"
	"testing"
)

func TestEveryCaseCanBeSolved(t *testing.T) {
	levels := []string{"A2", "B1", "B2"}
	seen := map[string]bool{}
	culprits, clues := map[int]int{}, map[int]int{}
	last := 0
	if len(All) < 10 {
		t.Fatalf("%d cases", len(All))
	}
	for _, c := range All {
		if seen[c.ID] || !slices.Contains(levels, c.Level) || slices.Index(levels, c.Level) < last {
			t.Errorf("%s: twice, or out of order at %s", c.ID, c.Level)
		}
		seen[c.ID], last = true, slices.Index(levels, c.Level)
		if !c.Fits(c.Answer) || len(c.Suspects) < 3 || len(c.Clues) < 4 || len(c.Words) < 5 {
			t.Errorf("%s: not whole", c.ID)
		}
		culprits[c.Answer.Suspect]++
		clues[c.Answer.Clue]++
		texts := append([]Text{c.Title, c.Why}, append(slices.Clone(c.Scene), c.Clues...)...)
		all := ""
		people := map[string]bool{}
		for _, s := range c.Suspects {
			if _, ok := s.Look(); !ok || people[s.Character] {
				t.Errorf("%s: no character %q, or twice", c.ID, s.Character)
			}
			people[s.Character] = true
			texts = append(append(texts, s.Role), s.Lines...)
		}
		for _, x := range texts {
			all += " " + strings.ToLower(x.En)
			if x.En == "" || x.Vi == "" {
				t.Errorf("%s: %+v is in one language", c.ID, x)
			}
		}
		if !strings.Contains(c.Why.En, c.Suspects[c.Answer.Suspect].Name) {
			t.Errorf("%s: the answer does not name %s", c.ID, c.Suspects[c.Answer.Suspect].Name)
		}
		for _, w := range c.Words {
			// "calm down" is said as "calm people down": its first word is there.
			if !strings.Contains(all, strings.Fields(w.Word)[0]) && !strings.Contains(all, strings.Fields(w.Word)[len(strings.Fields(w.Word))-1]) {
				t.Errorf("%s: %q is not in it", c.ID, w.Word)
			}
		}
	}
	// No place is where the answer usually is.
	for _, m := range []map[int]int{culprits, clues} {
		for at, n := range m {
			if n > len(All)/2 {
				t.Errorf("%d answers of %d are at %d", n, len(All), at)
			}
		}
	}
}

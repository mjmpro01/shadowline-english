package hunt

import (
	"strings"
	"testing"
)

func TestEverySentenceHasOneWrongWord(t *testing.T) {
	seen := map[string]bool{}
	for _, level := range []string{"A1", "A2", "B1", "B2"} {
		if n := len(ByLevel[level]); n < 30 {
			t.Errorf("%d sentences at %s", n, level)
		}
	}
	if len(ByLevel) != 4 {
		t.Errorf("levels: %d", len(ByLevel))
	}
	for id, l := range Lines {
		text := strings.Join(l.Words, " ")
		if seen[text] || len(l.Words) < 4 || len(l.Words) > 13 || l.Why == "" {
			t.Errorf("%s: %q is there twice, too short, too long or not explained", id, text)
		}
		seen[text] = true
		o := l.Options
		if !strings.HasPrefix(l.Words[l.At], o[0]) || !strings.HasPrefix(l.Right, o[1]) || o[0] == o[1] || o[1] == o[2] || o[0] == o[2] {
			t.Errorf("%s: %q at %d of %q", id, o, l.At, text)
		}
		if !strings.ContainsAny(text[len(text)-1:], ".?!") || strings.Count(l.Prompt, "___") != 1 {
			t.Errorf("%s: %q", id, l.Prompt)
		}
	}
	if l := Lines["a1-18"]; l.At != 5 || l.Words[5] != "he." || l.Right != "him." || l.Prompt != "Please give this letter to ___." {
		t.Errorf("%+v", l)
	}
}

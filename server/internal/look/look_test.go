package look

import (
	"strings"
	"testing"
)

func TestLessonsAreWhole(t *testing.T) {
	who := map[string]bool{"man": true, "woman": true, "boy": true, "girl": true}
	verbs := map[string]Verb{}
	ids := map[string]bool{}
	for _, u := range All {
		if ids[u.ID] || u.Title.En == "" || u.Title.Vi == "" || len(u.Verbs) != 5 {
			t.Errorf("%s: %+v", u.ID, u.Title)
		}
		ids[u.ID] = true
		for _, v := range u.Verbs {
			if _, twice := verbs[v.ID]; twice || v.Base == "" || !strings.Contains(v.Ing, "ing") || v.Vi == "" || len(v.Objects) == 0 {
				t.Errorf("%s: %+v", u.ID, v)
			}
			verbs[v.ID] = v
		}
		// A picture shows only what this lesson or one before it taught.
		check := func(p Picture) {
			t.Helper()
			v, ok := verbs[p.Verb]
			if _, has := v.Objects[p.Object]; !ok || !has || !who[p.Who] {
				t.Errorf("%s: no picture of %+v", u.ID, p)
			}
		}
		check(u.Cover)
		asks, told := 0, map[string]bool{}
		for _, l := range u.Story {
			check(l.Picture)
			told[l.Picture.Verb] = true
			if !strings.Contains(l.Text, verbs[l.Picture.Verb].Ing) {
				t.Errorf("%s: %q does not say what its picture shows", u.ID, l.Text)
			}
			if l.Ask != nil {
				asks++
				check(l.Ask.Right)
				check(l.Ask.Wrong)
				if l.Ask.Right == l.Ask.Wrong || !strings.HasSuffix(l.Ask.Q, "?") {
					t.Errorf("%s: %+v", u.ID, l.Ask)
				}
			}
		}
		if asks != 2 || len(u.Story) != 6 {
			t.Errorf("%s: %d lines, %d questions", u.ID, len(u.Story), asks)
		}
		for _, v := range u.Verbs {
			if !told[v.ID] {
				t.Errorf("%s: the story leaves out %s", u.ID, v.ID)
			}
		}
	}
}

func TestStars(t *testing.T) {
	for slips, want := range map[int]int{0: 3, 1: 3, 2: 2, 4: 2, 5: 1, 40: 1} {
		if got := Stars(slips); got != want {
			t.Errorf("%d slips: %d stars", slips, got)
		}
	}
}

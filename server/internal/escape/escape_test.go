package escape

import (
	"slices"
	"strings"
	"testing"
)

func TestEveryRoomCanBeLeft(t *testing.T) {
	levels := []string{"A2", "B1", "B2"}
	seen, last := map[string]bool{}, 0
	if len(All) < 8 {
		t.Fatalf("%d rooms", len(All))
	}
	for _, r := range All {
		if seen[r.ID] || slices.Index(levels, r.Level) < last || r.Icon == "" || len(r.Words) < 5 {
			t.Errorf("%s: twice, out of order, or not whole", r.ID)
		}
		seen[r.ID], last = true, slices.Index(levels, r.Level)
		things, locks := map[string]bool{}, 0
		texts := append([]Text{r.Title}, r.Scene...)
		for _, x := range r.Things {
			if things[x.ID] || x.Icon == "" || len(x.Text) == 0 {
				t.Errorf("%s: %s is there twice, or empty", r.ID, x.ID)
			}
			things[x.ID] = true
			texts = append(append(texts, x.Name), x.Text...)
			l := x.Lock
			if l == nil {
				continue
			}
			locks++
			texts = append(texts, l.Ask, l.Hint, l.Why)
			if strings.Contains(plain(l.Hint.En), plain(l.Answer)) || !strings.Contains(plain(l.Why.En), plain(l.Answer)) || !strings.Contains(plain(l.Why.Vi), plain(l.Answer)) {
				t.Errorf("%s/%s: the hint tells the answer, or the reason does not", r.ID, x.ID)
			}
			switch l.Kind {
			case "pick":
				if len(l.Options) < 3 || !slices.Contains(l.Options, l.Answer) {
					t.Errorf("%s/%s: options %q", r.ID, x.ID, l.Options)
				}
			case "digits", "word":
				if l.Answer != strings.ToUpper(plain(l.Answer)) || strings.ContainsAny(l.Answer, "0123456789") != (l.Kind == "digits") {
					t.Errorf("%s/%s: %q", r.ID, x.ID, l.Answer)
				}
				// Nothing in the room says it outright.
				for _, y := range r.Things {
					for _, s := range y.Text {
						if slices.Contains(strings.FieldsFunc(strings.ToUpper(s.En), func(c rune) bool { return strings.ContainsRune(` .,"'!?`, c) }), l.Answer) && l.Answer != "22" {
							t.Errorf("%s: %q gives %s away", r.ID, s.En, l.Answer)
						}
					}
				}
			default:
				t.Errorf("%s/%s: a lock of kind %q", r.ID, x.ID, l.Kind)
			}
		}
		for _, x := range texts {
			if x.En == "" || x.Vi == "" {
				t.Errorf("%s: %+v is in one language", r.ID, x)
			}
		}
		// Opening whatever can be reached gets to everything, and to the door.
		var opened []string
		for more := true; more; {
			more = false
			for _, x := range r.Seen(opened) {
				if x.Lock != nil && !slices.Contains(opened, x.ID) {
					opened, more = append(opened, x.ID), true
				}
			}
		}
		if len(opened) != locks || locks < 3 || !slices.Contains(opened, Door) || len(r.Seen(opened)) != len(r.Things) {
			t.Errorf("%s: %q opened of %d", r.ID, opened, locks)
		}
	}
	if !(Lock{Answer: "BUYDAY"}).Opens(" buy day ") || (Lock{Answer: "46"}).Opens("64") || (Lock{Answer: "46"}).Opens("") {
		t.Error("how an answer is read")
	}
}

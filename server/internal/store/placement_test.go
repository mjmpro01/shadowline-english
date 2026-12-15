package store

import "testing"

func TestAPlacementRecommendsTheFirstStageBelowTheMark(t *testing.T) {
	order := []string{"zero", "a1", "a2", "b1", "b2", "hero"}
	for _, c := range []struct {
		scores map[string]int
		want   string
	}{
		{map[string]int{"zero": 50}, "zero"},
		{map[string]int{"zero": 100, "a1": 75, "a2": 50}, "a2"},
		{map[string]int{"zero": 100, "a1": 100, "a2": 100, "b1": 100, "b2": 75, "hero": 100}, "hero"},
		{map[string]int{"zero": 100, "a1": 100, "a2": 100, "b1": 100, "b2": 75, "hero": 25}, "hero"},
	} {
		if got, err := PlacementStage(order, c.scores); err != nil || got != c.want {
			t.Errorf("%v: got %q, %v; want %q", c.scores, got, err, c.want)
		}
	}
	for _, bad := range []map[string]int{
		{},
		{"zero": 101},
		{"zero": -1},
		{"a1": 25},                   // not from the first stage
		{"zero": 100, "a2": 25},      // a gap
		{"zero": 25, "a1": 25},       // went on past a failed block
		{"zero": 100, "a1": 100},     // stopped after passing
		{"zero": 100, "nowhere": 25}, // not a stage
	} {
		if got, err := PlacementStage(order, bad); err == nil {
			t.Errorf("%v: got %q, want a refusal", bad, got)
		}
	}
}

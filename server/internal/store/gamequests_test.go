package store

import (
	"fmt"
	"slices"
	"testing"

	"github.com/google/uuid"
)

func TestADaysGameQuests(t *testing.T) {
	user := uuid.New()
	seen := map[string]bool{}
	for d := range 200 {
		day := fmt.Sprint("day", d)
		a := questsOfDay(user, day, false, false)
		if len(a) != 3 || !slices.Equal(a, questsOfDay(user, day, false, false)) {
			t.Fatalf("%s: %v, then something else", day, a)
		}
		for _, q := range a {
			seen[q.kind] = true
		}
		for _, q := range questsOfDay(user, day, true, true) {
			if q.kind == QuestCase || q.kind == QuestRoom {
				t.Fatalf("%s: %s with none left", day, q.kind)
			}
		}
	}
	if len(seen) != 11 {
		t.Errorf("only %v come up", seen)
	}
}

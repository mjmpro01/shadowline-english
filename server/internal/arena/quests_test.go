package arena

import "testing"

func TestADaysQuestsAreTheSameAllDayAndChangeTheNext(t *testing.T) {
	a := QuestsFor("u1", "2026-12-09", false)
	if len(a) != QuestsPerDay {
		t.Fatalf("%d quests", len(a))
	}
	again := QuestsFor("u1", "2026-12-09", false)
	for i := range a {
		if a[i] != again[i] {
			t.Fatalf("a second look changed them: %v vs %v", a, again)
		}
	}
	seen := map[string]bool{}
	for _, q := range a {
		if seen[q.Kind] || q.Target < 1 {
			t.Fatalf("%v", a)
		}
		seen[q.Kind] = true
	}
	differs := false
	for d := 10; d < 20 && !differs; d++ {
		other := QuestsFor("u1", "2026-12-"+string(rune('0'+d/10))+string(rune('0'+d%10)), false)
		for i := range other {
			if other[i] != a[i] {
				differs = true
			}
		}
	}
	if !differs {
		t.Fatal("ten days running gave the same quests")
	}
}

func TestTheTopOfTheTowerHasNoNewFloorToClear(t *testing.T) {
	for d := 1; d <= 28; d++ {
		day := "2026-02-" + string(rune('0'+d/10)) + string(rune('0'+d%10))
		for _, q := range QuestsFor("u2", day, true) {
			if q.Kind == QuestClearNewFloor {
				t.Fatalf("%s asked to clear a new floor", day)
			}
		}
	}
}

func TestTheCheckinRound(t *testing.T) {
	if r := Checkin(1); r.Coins != 20 || r.FillEnergy {
		t.Fatalf("%+v", r)
	}
	if r := Checkin(3); !r.FillEnergy {
		t.Fatalf("%+v", r)
	}
	if r := Checkin(7); r.Coins != 200 || !r.FillEnergy {
		t.Fatalf("%+v", r)
	}
	if r := Checkin(8); r.Day != 1 || r.Coins != 20 {
		t.Fatalf("day eight starts again: %+v", r)
	}
	if len(CheckinRound()) != CheckinDays {
		t.Fatal("round")
	}
}

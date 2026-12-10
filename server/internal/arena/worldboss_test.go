package arena

import "testing"

func TestTheWeeksBossIsTheSameAllWeekAndLegendary(t *testing.T) {
	a := WorldBossCharacter("2026-12-07")
	if a.ID != WorldBossCharacter("2026-12-07").ID || a.Tier != Legendary {
		t.Fatalf("%+v", a)
	}
	seen := map[string]bool{}
	for _, w := range []string{"2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"} {
		seen[WorldBossCharacter(w).ID] = true
	}
	if len(seen) < 2 {
		t.Fatal("the same boss every week")
	}
	o := BossOpponent(a, "2026-12-07")
	if !o.Boss || o.HP != BossDuelHP || o.ID != "worldboss:2026-12-07" || len(o.Levels) == 0 || len(o.Kinds) == 0 {
		t.Fatalf("%+v", o)
	}
}

func TestTheBossIsAsStrongAsTheArenaIsBusy(t *testing.T) {
	if WorldBossHP(0) != WorldBossHP(5) || WorldBossHP(20) != 4*WorldBossHP(5) {
		t.Fatalf("%d %d %d", WorldBossHP(0), WorldBossHP(5), WorldBossHP(20))
	}
}

func TestWhatTheBossPays(t *testing.T) {
	if BossReward(true, 1) != 650 || BossReward(true, 3) != 350 || BossReward(true, 4) != 150 {
		t.Fatal("fallen")
	}
	if BossReward(false, 1) != 50 {
		t.Fatal("standing")
	}
}

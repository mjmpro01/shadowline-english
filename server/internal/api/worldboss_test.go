package api_test

import (
	"context"
	"net/http"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/shadowline/server/internal/arena"
	"github.com/shadowline/server/internal/store"
)

// The week's boss: every learner takes it on together.

type worldBossJSON struct {
	Week       string `json:"week"`
	HPMax      int    `json:"hpMax"`
	HP         int    `json:"hp"`
	Defeated   bool   `json:"defeated"`
	MyDamage   int    `json:"myDamage"`
	FightsLeft int    `json:"fightsLeft"`
	Character  struct {
		ID   string `json:"id"`
		Tier string `json:"tier"`
	} `json:"character"`
	Board []struct {
		Rank   int  `json:"rank"`
		Damage int  `json:"damage"`
		IsYou  bool `json:"isYou"`
	} `json:"board"`
}

type bossDuelJSON struct {
	ID         int64  `json:"id"`
	Turn       int    `json:"turn"`
	State      string `json:"state"`
	Kind       string `json:"kind"`
	BossDamage int    `json:"bossDamage"`
	BossHP     int    `json:"bossHp"`
	BossHPMax  int    `json:"bossHpMax"`
}

func (h *harness) startBoss(t *testing.T, c *client) bossDuelJSON {
	t.Helper()
	return expect[struct {
		Duel bossDuelJSON `json:"duel"`
	}](t, c.json("POST", "/api/arena/boss/start", nil), http.StatusOK).Duel
}

// fightBoss answers a boss duel right until it ends.
func (h *harness) fightBoss(t *testing.T, c *client, user uuid.UUID, d bossDuelJSON) bossDuelJSON {
	t.Helper()
	for range arena.BossTurns + 2 {
		got := expect[struct {
			Duel bossDuelJSON `json:"duel"`
		}](t, c.json("POST", "/api/arena/duel/answer", map[string]any{"id": d.ID, "turn": d.Turn, "answer": h.key(t, user)}),
			http.StatusOK)
		d = got.Duel
		if d.State != "active" {
			return d
		}
	}
	t.Fatalf("the boss duel never ended: %+v", d)
	return d
}

func TestTheWeeksBossIsFoughtTogether(t *testing.T) {
	h := newHarness(t)
	c, id := h.fighter(t, "hero@example.com")

	// Put up once, however many ask at once.
	var wg sync.WaitGroup
	for range 4 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			expect[worldBossJSON](t, c.json("GET", "/api/arena/boss", nil), http.StatusOK)
		}()
	}
	wg.Wait()
	var bosses int
	if err := h.pool.QueryRow(context.Background(), `select count(*)::int from world_bosses`).Scan(&bosses); err != nil || bosses != 1 {
		t.Fatalf("%d bosses: %v", bosses, err)
	}
	boss := expect[worldBossJSON](t, c.json("GET", "/api/arena/boss", nil), http.StatusOK)
	if boss.HPMax != arena.WorldBossHP(0) || boss.HP != boss.HPMax || boss.Character.Tier != "legendary" || boss.FightsLeft != 3 {
		t.Fatalf("a fresh boss: %+v", boss)
	}

	d := h.startBoss(t, c)
	if d.Kind != "boss" || d.BossHPMax != boss.HPMax || d.BossHP != boss.HPMax {
		t.Fatalf("a boss duel: %+v", d)
	}
	d = h.fightBoss(t, c, id, d)
	if d.BossDamage <= 0 || d.Turn > arena.BossTurns {
		t.Fatalf("after the fight: %+v", d)
	}
	after := expect[worldBossJSON](t, c.json("GET", "/api/arena/boss", nil), http.StatusOK)
	if after.HP != boss.HPMax-d.BossDamage || after.MyDamage != d.BossDamage || after.FightsLeft != 2 {
		t.Fatalf("the pool after: %+v (dealt %d)", after, d.BossDamage)
	}
	if len(after.Board) != 1 || !after.Board[0].IsYou || after.Board[0].Damage != d.BossDamage {
		t.Fatalf("board: %+v", after.Board)
	}

	// Three a day: two more, given up at once, and the fourth is refused.
	for range 2 {
		h.startBoss(t, c)
		expectStatus(t, c.json("POST", "/api/arena/duel/flee", nil), http.StatusNoContent)
	}
	expectCode(t, c.json("POST", "/api/arena/boss/start", nil), http.StatusConflict, "boss.tired")
}

func TestTheLastBlowFellsTheBoss(t *testing.T) {
	h := newHarness(t)
	c, id := h.fighter(t, "finisher@example.com")
	expect[worldBossJSON](t, c.json("GET", "/api/arena/boss", nil), http.StatusOK)
	if _, err := h.pool.Exec(context.Background(), `update world_bosses set damage = hp_max - 1`); err != nil {
		t.Fatal(err)
	}
	h.fightBoss(t, c, id, h.startBoss(t, c))
	boss := expect[worldBossJSON](t, c.json("GET", "/api/arena/boss", nil), http.StatusOK)
	if !boss.Defeated || boss.HP != 0 {
		t.Fatalf("not felled: %+v", boss)
	}
	expectCode(t, c.json("POST", "/api/arena/boss/start", nil), http.StatusConflict, "boss.defeated")
}

func TestAWeeksBossPaysOnceTheWeekIsOver(t *testing.T) {
	h := newHarness(t)
	ctx := context.Background()
	start, _ := store.WeekOf(time.Now())
	last := start.AddDate(0, 0, -7).Format("2006-01-02")
	if _, err := h.pool.Exec(ctx, `insert into world_bosses (week, character, hp_max, damage, defeated_at)
		values ($1::date, 'tower_master', 100, 100, now())`, last); err != nil {
		t.Fatal(err)
	}
	users := make([]uuid.UUID, 4)
	for i := range users {
		email := []string{"a", "b", "c", "d"}[i] + "@example.com"
		h.login(email)
		users[i] = h.userID(t, email)
		if _, err := h.pool.Exec(ctx, `insert into world_boss_hits (week, user_id, damage, fights) values ($1::date, $2, $3, 1)`,
			last, users[i], 40-10*i); err != nil {
			t.Fatal(err)
		}
	}
	before := make([]int, 4)
	for i, u := range users {
		before[i] = h.coins(t, u)
	}
	var wg sync.WaitGroup
	for range 3 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			if err := h.store.SettleWorldBosses(ctx, time.Now()); err != nil {
				t.Error(err)
			}
		}()
	}
	wg.Wait()
	for i, u := range users {
		if got, want := h.coins(t, u)-before[i], arena.BossReward(true, i+1); got != want {
			t.Errorf("rank %d paid %d, want %d", i+1, got, want)
		}
	}
	var settled bool
	if err := h.pool.QueryRow(ctx, `select settled_at is not null from world_bosses where week = $1::date`, last).Scan(&settled); err != nil || !settled {
		t.Fatalf("not settled: %v", err)
	}
}

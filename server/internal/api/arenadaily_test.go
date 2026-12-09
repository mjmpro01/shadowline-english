package api_test

import (
	"context"
	"fmt"
	"net/http"
	"slices"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/shadowline/server/internal/arena"
	"github.com/shadowline/server/internal/store"
)

// The Arena's day: three quests from the day's duels, a chest for all three,
// and a check-in that pays more for every day running.

type dailyQuestJSON struct {
	Kind     string `json:"kind"`
	Target   int    `json:"target"`
	Progress int    `json:"progress"`
	Done     bool   `json:"done"`
	Claimed  bool   `json:"claimed"`
}

type dailyArenaJSON struct {
	Day    string           `json:"day"`
	Quests []dailyQuestJSON `json:"quests"`
	Chest  struct {
		Ready   bool `json:"ready"`
		Claimed bool `json:"claimed"`
	} `json:"chest"`
	Checkin struct {
		Streak       int  `json:"streak"`
		ClaimedToday bool `json:"claimedToday"`
		Next         int  `json:"next"`
	} `json:"checkin"`
	Unclaimed int `json:"unclaimed"`
}

// fighterWithQuest is a learner whose quests today include this one: which
// three a learner gets is decided by who they are, so the test looks for one.
func (h *harness) fighterWithQuest(t *testing.T, kind string) (*client, uuid.UUID) {
	t.Helper()
	day, _, _ := store.VietnamDay(time.Now())
	for i := range 60 {
		email := fmt.Sprintf("quester%d@example.com", i)
		c, id := h.fighter(t, email)
		if slices.ContainsFunc(arena.QuestsFor(id.String(), day, false), func(q arena.Quest) bool { return q.Kind == kind }) {
			return c, id
		}
	}
	t.Fatalf("no learner was given %s", kind)
	return nil, uuid.Nil
}

func TestADaysQuestsAreCountedFromItsDuelsAndPaidOnce(t *testing.T) {
	h := newHarness(t)
	c, id := h.fighterWithQuest(t, arena.QuestWinDuels)

	day := expect[dailyArenaJSON](t, c.json("GET", "/api/arena/daily", nil), http.StatusOK)
	if len(day.Quests) != 3 || day.Chest.Ready {
		t.Fatalf("a fresh day: %+v", day)
	}
	expectCode(t, c.json("POST", "/api/arena/quests/claim", map[string]any{"quest": arena.QuestWinDuels}),
		http.StatusConflict, "quest.notDone")
	expectCode(t, c.json("POST", "/api/arena/quests/claim", map[string]any{"quest": "bake_bread"}),
		http.StatusBadRequest, "quest.unknown")
	expectCode(t, c.json("POST", "/api/arena/quests/claim", map[string]any{"quest": arena.QuestChest}),
		http.StatusConflict, "quest.notDone")

	// Two duels won with right answers.
	for range 2 {
		if d := h.playOut(t, c, id, h.startDuel(t, c, 1), true); d.State != "won" {
			t.Fatalf("not won: %+v", d)
		}
	}
	day = expect[dailyArenaJSON](t, c.json("GET", "/api/arena/daily", nil), http.StatusOK)
	i := slices.IndexFunc(day.Quests, func(q dailyQuestJSON) bool { return q.Kind == arena.QuestWinDuels })
	if q := day.Quests[i]; q.Progress != 2 || !q.Done || q.Claimed {
		t.Fatalf("win two duels: %+v", q)
	}
	if day.Unclaimed < 1 {
		t.Fatalf("nothing waiting: %+v", day)
	}

	// Claimed from four tabs at once: paid once.
	before := h.coins(t, id)
	if _, err := h.pool.Exec(context.Background(), `update fighters set energy = 0 where user_id = $1`, id); err != nil {
		t.Fatal(err)
	}
	var wg sync.WaitGroup
	statuses := make([]int, 4)
	for n := range statuses {
		wg.Add(1)
		go func() {
			defer wg.Done()
			statuses[n] = c.json("POST", "/api/arena/quests/claim", map[string]any{"quest": arena.QuestWinDuels}).StatusCode
		}()
	}
	wg.Wait()
	ok := 0
	for _, s := range statuses {
		if s == http.StatusOK {
			ok++
		}
	}
	if ok != 1 {
		t.Fatalf("claims answered %v", statuses)
	}
	if got := h.coins(t, id); got != before+arena.QuestCoins {
		t.Fatalf("coins %d, want %d", got, before+arena.QuestCoins)
	}
	var energy int
	if err := h.pool.QueryRow(context.Background(), `select energy from fighters where user_id = $1`, id).Scan(&energy); err != nil {
		t.Fatal(err)
	}
	if energy != arena.QuestEnergy {
		t.Fatalf("energy %d", energy)
	}
	expectCode(t, c.json("POST", "/api/arena/quests/claim", map[string]any{"quest": arena.QuestWinDuels}),
		http.StatusConflict, "quest.claimed")
}

func TestTheCheckinPaysMoreForEveryDayRunning(t *testing.T) {
	h := newHarness(t)
	c, id := h.fighter(t, "checkin@example.com")
	ctx := context.Background()

	day := expect[dailyArenaJSON](t, c.json("GET", "/api/arena/daily", nil), http.StatusOK)
	if day.Checkin.ClaimedToday || day.Checkin.Next != 1 {
		t.Fatalf("before: %+v", day.Checkin)
	}
	before := h.coins(t, id)
	got := expect[struct {
		Reward arena.CheckinReward `json:"reward"`
		Daily  dailyArenaJSON      `json:"daily"`
	}](t, c.json("POST", "/api/arena/checkin", nil), http.StatusOK)
	if got.Reward.Day != 1 || got.Reward.Coins != 20 || !got.Daily.Checkin.ClaimedToday || got.Daily.Checkin.Streak != 1 {
		t.Fatalf("first: %+v", got)
	}
	if h.coins(t, id) != before+20 {
		t.Fatal("not paid")
	}
	expectCode(t, c.json("POST", "/api/arena/checkin", nil), http.StatusConflict, "checkin.done")

	// Tomorrow continues the round; a day missed starts it again.
	reward, _, err := h.store.ClaimCheckin(ctx, id, time.Now().Add(24*time.Hour))
	if err != nil || reward.Day != 2 || reward.Coins != 30 {
		t.Fatalf("tomorrow: %+v %v", reward, err)
	}
	reward, _, err = h.store.ClaimCheckin(ctx, id, time.Now().Add(72*time.Hour))
	if err != nil || reward.Day != 1 {
		t.Fatalf("after a day missed: %+v %v", reward, err)
	}

	// The seventh day: the big one, and the energy filled.
	other, otherID := h.fighter(t, "seventh@example.com")
	today, _, _ := store.VietnamDay(time.Now())
	if _, err := h.pool.Exec(ctx, `
		insert into arena_checkins (user_id, day, streak) values ($1, $2::date - 1, 6);
		`, otherID, today); err != nil {
		t.Fatal(err)
	}
	if _, err := h.pool.Exec(ctx, `update fighters set energy = 0, energy_at = now() where user_id = $1`, otherID); err != nil {
		t.Fatal(err)
	}
	seventh := expect[struct {
		Reward arena.CheckinReward `json:"reward"`
	}](t, other.json("POST", "/api/arena/checkin", nil), http.StatusOK)
	if seventh.Reward.Day != 7 || seventh.Reward.Coins != 200 || !seventh.Reward.FillEnergy {
		t.Fatalf("seventh: %+v", seventh)
	}
	var energy int
	if err := h.pool.QueryRow(ctx, `select energy from fighters where user_id = $1`, otherID).Scan(&energy); err != nil {
		t.Fatal(err)
	}
	if energy != arena.EnergyMax {
		t.Fatalf("energy %d", energy)
	}

	// No fighter, no check-in.
	expectCode(t, h.login("nobody@example.com").json("POST", "/api/arena/checkin", nil), http.StatusConflict, "arena.noFighter")
}

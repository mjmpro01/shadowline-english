package api_test

import (
	"context"
	"net/http"
	"testing"

	"github.com/shadowline/server/internal/store"
)

func TestGameQuestsPayOnceEachAndAChestForAll(t *testing.T) {
	h := newHarness(t)
	c := h.login("learner@example.com")
	quests := func() store.GameQuests {
		t.Helper()
		return expect[store.GameQuests](t, c.do("GET", "/api/games/quests", "", nil), http.StatusOK)
	}
	claim := func(quest string) *http.Response {
		return c.json("POST", "/api/games/quests/claim", map[string]string{"quest": quest})
	}
	q := quests()
	if len(q.Quests) != 3 || q.Chest.Ready || q.Chest.Coins != 20 {
		t.Fatalf("%+v", q)
	}
	for _, x := range q.Quests {
		if x.Progress != 0 || x.Done || x.Coins != 10 {
			t.Fatalf("%+v", x)
		}
	}
	expectStatus(t, claim(q.Quests[0].Kind), http.StatusConflict)
	expectStatus(t, claim("chest"), http.StatusConflict)
	expectStatus(t, claim("nothing"), http.StatusBadRequest)

	run := func(sql string) {
		t.Helper()
		if _, err := h.pool.Exec(context.Background(), sql); err != nil {
			t.Fatal(err)
		}
	}
	// What was done two days ago does not count; what is done today does.
	plays := func(at string) {
		t.Helper()
		run(`insert into game_plays (user_id, play_key, game, level, score, points, right_n, wrong_n, streak, at)
			select u.id, gen_random_uuid(), g, 'A1', 100, 100, 12, 0, 12, ` + at + `
			from users u, unnest(array['catch', 'build', 'match', 'hunt', 'cafe', 'ear']) g where u.email = 'learner@example.com'`)
	}
	plays(`now() - interval '2 days'`)
	if q = quests(); q.Quests[0].Progress != 0 {
		t.Fatalf("from another day: %+v", q)
	}
	plays(`now()`)
	run(`insert into case_files (user_id, case_id, misses, stars, closed_at) select id, 'vase', 0, 3, now() from users where email = 'learner@example.com'`)
	run(`insert into escapes (user_id, room_id, stars, out_at) select id, 'kitchen', 3, now() from users where email = 'learner@example.com'`)
	run(`insert into look_units (user_id, unit_id, stars) select id, 'food', 3 from users where email = 'learner@example.com'`)
	q = quests()
	if !q.Chest.Ready {
		t.Fatalf("all done: %+v", q)
	}
	coins := `select coalesce(sum(coins), 0)::int from wallets w join users u on u.id = w.user_id where u.email = 'learner@example.com'`
	before := h.count(t, coins)
	for _, x := range q.Quests {
		if x.Progress != x.Target {
			t.Fatalf("%+v", x)
		}
		expectStatus(t, claim(x.Kind), http.StatusOK)
		expectStatus(t, claim(x.Kind), http.StatusConflict)
	}
	got := expect[store.GameQuests](t, claim("chest"), http.StatusOK)
	if !got.Chest.Claimed || !got.Quests[2].Claimed {
		t.Fatalf("%+v", got)
	}
	if n := h.count(t, coins) - before; n != 50 {
		t.Fatalf("%d coins", n)
	}
}

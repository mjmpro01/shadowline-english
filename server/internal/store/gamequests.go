package store

import (
	"context"
	"hash/fnv"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shadowline/server/internal/cases"
	"github.com/shadowline/server/internal/escape"
)

// Nhiệm vụ Trò chơi: three things to do in the games each day, counted from
// what was played, and a chest for all three. Coins, once a day each.

// The quests that are not a game's name: the others are right answers in it.
const (
	QuestRun   = "run"   // right answers in a row, in one play
	QuestGames = "games" // different games, five right in each
	QuestCase  = "case"  // cases closed
	QuestRoom  = "room"  // rooms left
	QuestLook  = "look"  // lessons of Nhìn là hiểu
)

// What a game quest pays, and the chest on top when all three are done.
const (
	GameQuestCoins = 10
	GameChestCoins = 20
	gameQuestChest = "chest"
)

type gameQuest struct {
	kind   string
	target int
}

// gameQuests is what a day draws from, one of each row: words, sentences, and
// something longer.
var gameQuests = [3][]gameQuest{
	{{GameCatch, 10}, {GameMatch, 10}, {GameCafe, 4}, {GameEar, 12}},
	{{GameBuild, 4}, {GameHunt, 5}},
	{{QuestRun, 6}, {QuestGames, 3}, {QuestCase, 1}, {QuestRoom, 1}, {QuestLook, 1}},
}

// GameQuest is one of the day's quests as the learner stands in it.
type GameQuest struct {
	Kind     string `json:"kind"`
	Target   int    `json:"target"`
	Progress int    `json:"progress"`
	Done     bool   `json:"done"`
	Claimed  bool   `json:"claimed"`
	Coins    int    `json:"coins"`
}

// GameQuests is a learner's day in the games.
type GameQuests struct {
	Quests []GameQuest `json:"quests"`
	Chest  DailyChest  `json:"chest"`
}

// questsOfDay is a learner's quests on a day: the same all day, whatever is
// done in it. noCase and noRoom are for a learner who had none left when it
// began.
func questsOfDay(user uuid.UUID, day string, noCase, noRoom bool) []gameQuest {
	h := fnv.New64a()
	_, _ = h.Write([]byte("games|" + user.String() + "|" + day))
	seed := h.Sum64()
	var out []gameQuest
	for _, row := range gameQuests {
		from := slices.DeleteFunc(slices.Clone(row), func(q gameQuest) bool {
			return noCase && q.kind == QuestCase || noRoom && q.kind == QuestRoom
		})
		seed = seed*6364136223846793005 + 1442695040888963407
		out = append(out, from[(seed>>33)%uint64(len(from))])
	}
	return out
}

func gameQuestsOf(ctx context.Context, q reader, user uuid.UUID, now time.Time) (GameQuests, error) {
	day, start, end := VietnamDay(now)
	out := GameQuests{Quests: []GameQuest{}}
	did := map[string]int{}
	rows, err := q.Query(ctx, `
		select game, sum(right_n)::int, max(streak)::int, bool_or(right_n >= $4)
		from game_plays where user_id = $1 and at >= $2 and at < $3 group by game`, user, start, end, gameRight)
	if err != nil {
		return out, err
	}
	var game string
	var right, streak int
	var played bool
	if _, err := pgx.ForEachRow(rows, []any{&game, &right, &streak, &played}, func() error {
		did[game] = right
		did[QuestRun] = max(did[QuestRun], streak)
		if played {
			did[QuestGames]++
		}
		return nil
	}); err != nil {
		return out, err
	}
	var closed, left, seen, oldCases, oldRooms int
	if err := q.QueryRow(ctx, `
		select (select count(*)::int from case_files where user_id = $1 and closed_at >= $2 and closed_at < $3),
		       (select count(*)::int from escapes where user_id = $1 and out_at >= $2 and out_at < $3),
		       (select count(*)::int from look_units where user_id = $1 and last_at >= $2 and last_at < $3),
		       (select count(*)::int from case_files where user_id = $1 and closed_at < $2),
		       (select count(*)::int from escapes where user_id = $1 and out_at < $2)`,
		user, start, end).Scan(&closed, &left, &seen, &oldCases, &oldRooms); err != nil {
		return out, err
	}
	did[QuestCase], did[QuestRoom], did[QuestLook] = closed, left, seen

	rows, err = q.Query(ctx, `select quest from game_quest_claims where user_id = $1 and day = $2`, user, day)
	if err != nil {
		return out, err
	}
	claimed, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return out, err
	}
	out.Chest = DailyChest{Ready: true, Claimed: slices.Contains(claimed, gameQuestChest), Coins: GameChestCoins}
	for _, x := range questsOfDay(user, day, oldCases >= len(cases.All), oldRooms >= len(escape.All)) {
		g := GameQuest{Kind: x.kind, Target: x.target, Progress: min(did[x.kind], x.target),
			Done: did[x.kind] >= x.target, Claimed: slices.Contains(claimed, x.kind), Coins: GameQuestCoins}
		out.Chest.Ready = out.Chest.Ready && g.Done
		out.Quests = append(out.Quests, g)
	}
	return out, nil
}

// GameQuestsOf is a learner's quests today.
func (s *Store) GameQuestsOf(ctx context.Context, user uuid.UUID, now time.Time) (GameQuests, error) {
	return gameQuestsOf(ctx, s.pool, user, now)
}

// ClaimGameQuest takes a done quest's coins, or the chest's once all three are
// done.
func (s *Store) ClaimGameQuest(ctx context.Context, user uuid.UUID, kind string, now time.Time) (GameQuests, error) {
	var out GameQuests
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		var err error
		if out, err = gameQuestsOf(ctx, tx, user, now); err != nil {
			return err
		}
		coins, done := out.Chest.Coins, out.Chest.Ready
		if kind != gameQuestChest {
			i := slices.IndexFunc(out.Quests, func(q GameQuest) bool { return q.Kind == kind })
			if i < 0 {
				return ErrQuestUnknown
			}
			coins, done = out.Quests[i].Coins, out.Quests[i].Done
		}
		if !done {
			return ErrQuestNotDone
		}
		day, _, _ := VietnamDay(now)
		// The key lets one of two taps through.
		tag, err := tx.Exec(ctx, `insert into game_quest_claims (user_id, day, quest) values ($1, $2, $3)
			on conflict do nothing`, user, day, kind)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrQuestClaimed
		}
		if err := credit(ctx, tx, user, "game_quest", kind, coins); err != nil {
			return err
		}
		out, err = gameQuestsOf(ctx, tx, user, now)
		return err
	})
	return out, err
}

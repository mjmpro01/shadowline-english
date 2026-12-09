package store

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shadowline/server/internal/arena"
)

// The Arena's day: three quests counted from the day's duels, a chest for
// all three, and a check-in that pays more for every day running.

var (
	// ErrQuestNotDone is a reward asked for before its quest is done.
	ErrQuestNotDone = errors.New("that quest is not done yet")
	// ErrQuestClaimed is a reward already taken today.
	ErrQuestClaimed = errors.New("already claimed today")
	// ErrQuestUnknown is not one of today's quests.
	ErrQuestUnknown = errors.New("not one of today's quests")
	// ErrCheckedIn is a second check-in on the same day.
	ErrCheckedIn = errors.New("already checked in today")
)

// DailyQuest is one of the day's quests as the learner stands in it.
type DailyQuest struct {
	Kind     string `json:"kind"`
	Target   int    `json:"target"`
	Progress int    `json:"progress"`
	Done     bool   `json:"done"`
	Claimed  bool   `json:"claimed"`
	Coins    int    `json:"coins"`
	Energy   int    `json:"energy"`
}

// DailyChest is the bonus for all three of the day's quests.
type DailyChest struct {
	Ready   bool `json:"ready"`
	Claimed bool `json:"claimed"`
	Coins   int  `json:"coins"`
}

// DailyCheckin is the check-in round: how many days running, whether today is
// in, and the reward the next check-in pays.
type DailyCheckin struct {
	Streak       int  `json:"streak"`
	ClaimedToday bool `json:"claimedToday"`
	// Next is the day of the round (1 to 7) the next check-in counts as:
	// today's, or tomorrow's once today is in.
	Next  int                   `json:"next"`
	Round []arena.CheckinReward `json:"round"`
}

// DailyArena is the Arena's day for one learner.
type DailyArena struct {
	Day     string       `json:"day"`
	Quests  []DailyQuest `json:"quests"`
	Chest   DailyChest   `json:"chest"`
	Checkin DailyCheckin `json:"checkin"`
	// Unclaimed is how many rewards are waiting: for the menu's dot.
	Unclaimed int `json:"unclaimed"`
}

// reader is a pool or a transaction: the day is read inside a claim's
// transaction, and outside one.
type reader interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

// questProgress counts what the day's duels did toward each quest.
func questProgress(ctx context.Context, q reader, user uuid.UUID, start, end time.Time) (map[string]int, error) {
	var wins, right, specials, shadows, fast, floors int
	err := q.QueryRow(ctx, `
		select
		  (select count(*)::int from duels where user_id = $1 and state = 'won' and ended_at >= $2 and ended_at < $3),
		  (select coalesce(sum(right_count), 0)::int from duels where user_id = $1 and started_at >= $2 and started_at < $3),
		  (select coalesce(sum(specials), 0)::int from duels where user_id = $1 and started_at >= $2 and started_at < $3),
		  (select count(*)::int from duels where user_id = $1 and kind = 'pvp' and state <> 'active'
		     and started_at >= $2 and started_at < $3),
		  (select coalesce(sum(fast), 0)::int from duels where user_id = $1 and started_at >= $2 and started_at < $3),
		  (select count(*)::int from duel_clears where user_id = $1 and first_at >= $2 and first_at < $3)`,
		user, start, end).Scan(&wins, &right, &specials, &shadows, &fast, &floors)
	return map[string]int{
		arena.QuestWinDuels:      wins,
		arena.QuestRightAnswers:  right,
		arena.QuestUseSpecial:    specials,
		arena.QuestFightShadow:   shadows,
		arena.QuestFastAnswers:   fast,
		arena.QuestClearNewFloor: floors,
	}, err
}

// towerDone is whether the learner has cleared the top of the tower.
func towerDone(ctx context.Context, q reader, user uuid.UUID) (bool, error) {
	var done bool
	err := q.QueryRow(ctx, `select exists (select 1 from duel_clears where user_id = $1 and floor = $2)`,
		user, len(arena.Tower)).Scan(&done)
	return done, err
}

func dailyArena(ctx context.Context, q reader, user uuid.UUID, now time.Time) (DailyArena, error) {
	day, start, end := VietnamDay(now)
	out := DailyArena{Day: day, Quests: []DailyQuest{}}
	done, err := towerDone(ctx, q, user)
	if err != nil {
		return out, err
	}
	progress, err := questProgress(ctx, q, user, start, end)
	if err != nil {
		return out, err
	}
	rows, err := q.Query(ctx, `select quest from arena_quest_claims where user_id = $1 and day = $2`, user, day)
	if err != nil {
		return out, err
	}
	claimed, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return out, err
	}
	allDone := true
	for _, quest := range arena.QuestsFor(user.String(), day, done) {
		got := progress[quest.Kind]
		dq := DailyQuest{
			Kind: quest.Kind, Target: quest.Target, Progress: min(got, quest.Target),
			Done: got >= quest.Target, Claimed: slices.Contains(claimed, quest.Kind),
			Coins: arena.QuestCoins, Energy: arena.QuestEnergy,
		}
		allDone = allDone && dq.Done
		if dq.Done && !dq.Claimed {
			out.Unclaimed++
		}
		out.Quests = append(out.Quests, dq)
	}
	out.Chest = DailyChest{Ready: allDone, Claimed: slices.Contains(claimed, arena.QuestChest), Coins: arena.ChestCoins}
	if out.Chest.Ready && !out.Chest.Claimed {
		out.Unclaimed++
	}

	out.Checkin.Round = arena.CheckinRound()
	var today, last int
	if err := q.QueryRow(ctx, `
		select coalesce((select streak from arena_checkins where user_id = $1 and day = $2), 0),
		       coalesce((select streak from arena_checkins where user_id = $1 and day = $2::date - 1), 0)`,
		user, day).Scan(&today, &last); err != nil {
		return out, err
	}
	if today > 0 {
		out.Checkin.Streak, out.Checkin.ClaimedToday = today, true
		out.Checkin.Next = arena.Checkin(today + 1).Day
	} else {
		out.Checkin.Streak = last
		out.Checkin.Next = arena.Checkin(last + 1).Day
		out.Unclaimed++
	}
	return out, nil
}

// DailyArenaOf is a learner's Arena day: quests, chest and check-in.
func (s *Store) DailyArenaOf(ctx context.Context, user uuid.UUID, now time.Time) (DailyArena, error) {
	return dailyArena(ctx, s.pool, user, now)
}

// ClaimQuest takes a done quest's reward, or the chest once all three are
// done. Once a day each.
func (s *Store) ClaimQuest(ctx context.Context, user uuid.UUID, kind string, now time.Time) (DailyArena, error) {
	var out DailyArena
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := lockFighter(ctx, tx, user); err != nil {
			return err
		}
		day, err := dailyArena(ctx, tx, user, now)
		if err != nil {
			return err
		}
		coins, energy := 0, 0
		if kind == arena.QuestChest {
			if !day.Chest.Ready {
				return ErrQuestNotDone
			}
			coins = arena.ChestCoins
		} else {
			i := slices.IndexFunc(day.Quests, func(q DailyQuest) bool { return q.Kind == kind })
			if i < 0 {
				return ErrQuestUnknown
			}
			if !day.Quests[i].Done {
				return ErrQuestNotDone
			}
			coins, energy = arena.QuestCoins, arena.QuestEnergy
		}
		tag, err := tx.Exec(ctx, `insert into arena_quest_claims (user_id, day, quest) values ($1, $2, $3)
			on conflict do nothing`, user, day.Day, kind)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrQuestClaimed
		}
		if err := credit(ctx, tx, user, "quest", kind, coins); err != nil {
			return err
		}
		if err := addEnergy(ctx, tx, user, energy, now); err != nil {
			return err
		}
		out, err = dailyArena(ctx, tx, user, now)
		return err
	})
	return out, err
}

// ClaimCheckin checks the learner in for today: the next day of the round,
// or the first again after a day missed.
func (s *Store) ClaimCheckin(ctx context.Context, user uuid.UUID, now time.Time) (arena.CheckinReward, DailyArena, error) {
	var reward arena.CheckinReward
	var out DailyArena
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := lockFighter(ctx, tx, user); err != nil {
			return err
		}
		day, _, _ := VietnamDay(now)
		var last int
		if err := tx.QueryRow(ctx, `
			select coalesce((select streak from arena_checkins where user_id = $1 and day = $2::date - 1), 0)`,
			user, day).Scan(&last); err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `insert into arena_checkins (user_id, day, streak) values ($1, $2, $3)
			on conflict do nothing`, user, day, last+1)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrCheckedIn
		}
		reward = arena.Checkin(last + 1)
		if err := credit(ctx, tx, user, "checkin", day, reward.Coins); err != nil {
			return err
		}
		if reward.FillEnergy {
			if err := addEnergy(ctx, tx, user, arena.EnergyMax, now); err != nil {
				return err
			}
		}
		out, err = dailyArena(ctx, tx, user, now)
		return err
	})
	return reward, out, err
}

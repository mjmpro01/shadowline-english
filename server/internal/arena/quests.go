package arena

import (
	"hash/fnv"
	"slices"
)

// The Arena's day: three quests to finish, and a reward for coming back, day
// after day, seven days running. Small, so a few minutes a day is enough; and
// different each day, so there is a reason to look.

// Quest kinds.
const (
	QuestWinDuels      = "win_duels"
	QuestRightAnswers  = "right_answers"
	QuestUseSpecial    = "use_special"
	QuestFightShadow   = "fight_shadow"
	QuestClearNewFloor = "clear_new_floor"
	QuestFastAnswers   = "fast_answers"
)

// QuestChest is the claim for finishing all three of a day's quests.
const QuestChest = "chest"

// What a quest pays, and the chest on top when all three are done.
const (
	QuestCoins  = 30
	QuestEnergy = 1
	ChestCoins  = 50
)

// FastSpeed is the share of the time left (0-100) that makes an answer fast.
const FastSpeed = 70

// Quest is one of a day's quests.
type Quest struct {
	Kind   string `json:"kind"`
	Target int    `json:"target"`
}

// Quests is every quest there is, in a fixed order.
var Quests = []Quest{
	{QuestWinDuels, 2},
	{QuestRightAnswers, 15},
	{QuestUseSpecial, 1},
	{QuestFightShadow, 1},
	{QuestClearNewFloor, 1},
	{QuestFastAnswers, 10},
}

// QuestsPerDay is how many quests a day gives.
const QuestsPerDay = 3

// QuestsFor is a learner's quests on a day: the same all day, different from
// one day to the next. A learner at the top of the tower has no new floor to
// clear, so is not asked to.
func QuestsFor(user string, day string, towerDone bool) []Quest {
	pool := make([]Quest, 0, len(Quests))
	for _, q := range Quests {
		if towerDone && q.Kind == QuestClearNewFloor {
			continue
		}
		pool = append(pool, q)
	}
	h := fnv.New64a()
	_, _ = h.Write([]byte(user + "|" + day))
	seed := h.Sum64()
	// A shuffle by the seed, then the first three, kept in the catalog's
	// order so the list reads the same way every day.
	order := make([]int, len(pool))
	for i := range order {
		order[i] = i
	}
	for i := len(order) - 1; i > 0; i-- {
		seed = seed*6364136223846793005 + 1442695040888963407
		j := int((seed >> 33) % uint64(i+1))
		order[i], order[j] = order[j], order[i]
	}
	picked := order[:min(QuestsPerDay, len(order))]
	slices.Sort(picked)
	out := make([]Quest, len(picked))
	for i, p := range picked {
		out[i] = pool[p]
	}
	return out
}

// CheckinDays is the length of the check-in round.
const CheckinDays = 7

// CheckinReward is what the n-th day running (1 to 7) pays: coins, and on the
// third and the seventh a full store of energy.
type CheckinReward struct {
	Day        int  `json:"day"`
	Coins      int  `json:"coins"`
	FillEnergy bool `json:"fillEnergy"`
}

var checkinCoins = [CheckinDays]int{20, 30, 40, 50, 60, 80, 200}

// Checkin is the reward of the n-th day running, counted from 1; after the
// seventh the round starts again.
func Checkin(n int) CheckinReward {
	day := (max(1, n)-1)%CheckinDays + 1
	return CheckinReward{Day: day, Coins: checkinCoins[day-1], FillEnergy: day == 3 || day == 7}
}

// CheckinRound is the seven rewards, for the screen.
func CheckinRound() []CheckinReward {
	out := make([]CheckinReward, CheckinDays)
	for i := range out {
		out[i] = Checkin(i + 1)
	}
	return out
}

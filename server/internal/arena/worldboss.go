package arena

import "hash/fnv"

// The week's boss: one fighter every learner takes on together. Its health is
// shared, each fight takes a bite out of it, and when it falls everyone who
// hit it is paid; the hardest hitters most. It never falls inside a single
// duel, so a fight is a fixed number of questions, or until the learner is
// knocked out.

const (
	// BossTurns is the questions a fight with the week's boss lasts.
	BossTurns = 10
	// BossFightsPerDay is how often a learner can take it on in a day.
	BossFightsPerDay = 3
	// BossDuelHP is the boss's health inside one duel: never reached.
	BossDuelHP = 1_000_000
	// BossXP is the experience a fight with it gives.
	BossXP = 15
	// bossHPPerLearner is its shared health for each learner who played the
	// Arena last week, with at least bossMinLearners counted: about what a
	// learner deals in a handful of fights.
	bossHPPerLearner = 500
	bossMinLearners  = 5
)

// What the week's boss pays, once the week is over: each learner who hit it,
// and the three who hit it hardest on top; less when it did not fall.
const (
	BossShare     = 150
	BossShareMiss = 50
)

// BossTopCoins is what the top three by damage get besides their share.
var BossTopCoins = [3]int{500, 300, 200}

var legendary = func() []Character {
	var out []Character
	for _, c := range Characters {
		if c.Tier == Legendary {
			out = append(out, c)
		}
	}
	return out
}()

// WorldBossCharacter is the week's boss, one of the legendary characters,
// chosen by the week so it is the same for everyone and changes each week.
func WorldBossCharacter(week string) Character {
	h := fnv.New32a()
	_, _ = h.Write([]byte("boss|" + week))
	return legendary[int(h.Sum32()%uint32(len(legendary)))]
}

// WorldBossHP is its shared health, for the learners who played last week.
func WorldBossHP(activeLastWeek int) int {
	return bossHPPerLearner * max(bossMinLearners, activeLastWeek)
}

// BossOpponent is the week's boss as a fighter in one duel.
func BossOpponent(c Character, week string) Opponent {
	return Opponent{
		ID: "worldboss:" + week, Name: c.Name, Character: c, Boss: true,
		// No defence, so a new fighter's hits land in full; a hit hard
		// enough that a few mistakes end the fight early.
		Atk: 14, Def: 0, HP: BossDuelHP,
		TimeDelta: 2, Telegraph: 3,
		Kinds:  []string{AskMeaning, AskListen, AskIPA, AskScramble, AskCloze, AskGrammar},
		Levels: []string{"B1", "B2"},
		XP:     BossXP,
	}
}

// BossReward is what one learner gets for a week's boss: their share, and
// the top three by damage (rank 1 to 3) more, if it fell.
func BossReward(defeated bool, rank int) int {
	if !defeated {
		return BossShareMiss
	}
	coins := BossShare
	if rank >= 1 && rank <= len(BossTopCoins) {
		coins += BossTopCoins[rank-1]
	}
	return coins
}

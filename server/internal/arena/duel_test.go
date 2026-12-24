package arena

import (
	"math"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestTheTowerClimbs(t *testing.T) {
	if len(Tower) != 30 {
		t.Fatalf("%d floors", len(Tower))
	}
	seen := map[string]bool{}
	for i, o := range Tower {
		if o.Floor != i+1 || seen[o.ID] || o.Name.En == "" || o.Name.Vi == "" {
			t.Errorf("floor %d: %+v", i+1, o)
		}
		seen[o.ID] = true
		if o.Boss != (o.Floor%5 == 0) {
			t.Errorf("floor %d: boss %v", o.Floor, o.Boss)
		}
		if o.Chapter != (i/15)+1 {
			t.Errorf("floor %d in chapter %d", o.Floor, o.Chapter)
		}
		if c, ok := CharacterByID(strings.TrimSuffix(o.ID, "@2")); o.Mirror == ok || (ok && o.Character.ID != c.ID) {
			t.Errorf("%s is drawn as %q", o.ID, o.Character.ID)
		}
		if o.Boss && TierRank(o.Character.Tier) < TierRank(Rare) {
			t.Errorf("boss %s is only %s", o.ID, o.Character.Tier)
		}
		if i > 0 && !o.Boss && !Tower[i-1].Boss && (o.HP <= Tower[i-1].HP || o.Atk < Tower[i-1].Atk) {
			t.Errorf("floor %d is not harder than %d", o.Floor, o.Floor-1)
		}
		if len(o.Kinds) == 0 || len(o.Levels) == 0 {
			t.Errorf("%s asks nothing", o.ID)
		}
	}
	if _, ok := Floor(0); ok {
		t.Fatal("floor 0")
	}
	if o, ok := Floor(15); !ok || !o.Boss || o.Chapter != 1 {
		t.Fatal("the first chapter ends with a boss")
	}
	if o, ok := Floor(30); !ok || !o.Boss || o.Chapter != 2 || TierRank(o.Character.Tier) != TierRank(Legendary) {
		t.Fatal("the top floor is a legendary boss")
	}
	if o, _ := Floor(16); !slices.Equal(o.Levels, []string{"B2"}) {
		t.Fatalf("chapter 2 asks B2: %v", o.Levels)
	}
	for _, n := range []int{20, 25, 30} {
		if BossBonus(n) <= BossBonus(n-5) {
			t.Errorf("boss %d pays no more than %d", n, n-5)
		}
	}
}

func TestAnAnswerHitsAsHardAsItIsQuick(t *testing.T) {
	base := Fight{Atk: 10, Def: 2, OppAtk: 8, OppDef: 3, HP: 50, OppHP: 50, Allowed: 10 * time.Second}
	cases := []struct {
		name  string
		f     func(*Fight)
		move  string
		dealt int
		taken int
	}{
		// The sooner, the harder: 1.6× at once, 0.6× at the buzzer.
		{"at once", func(f *Fight) { f.Right = true }, MoveHeavy, 16 - 3, 0},
		{"quick and right", func(f *Fight) { f.Right, f.Elapsed = true, 3*time.Second }, MoveHeavy, 13 - 3, 0},
		// Late enough and they hit back: 0.4 of their 8, less defence.
		{"slow and right", func(f *Fight) { f.Right, f.Elapsed = true, 7*time.Second }, MoveLight, 9 - 3, 3 - 2},
		{"right at the buzzer", func(f *Fight) { f.Right, f.Elapsed = true, 10*time.Second }, MoveLight, 6 - 3, 6 - 2},
		{"wrong", func(f *Fight) {}, MoveHit, 0, 8 - 2},
		{"a special, armed and full", func(f *Fight) { f.Right, f.Special, f.Rage, f.Elapsed = true, true, 100, 8*time.Second }, MoveSpecial, 30 - 3, 0},
		{"a special, not full", func(f *Fight) { f.Right, f.Special, f.Rage, f.Elapsed = true, true, 60, 8*time.Second }, MoveLight, 8 - 3, 4 - 2},
		{"a big attack blocked", func(f *Fight) { f.Block, f.Right = true, true }, MoveBlock, 7, 0},
		{"a big attack missed", func(f *Fight) { f.Block = true }, MoveHit, 0, 14 - 2},
		{"armour never makes a hit nothing", func(f *Fight) { f.Def = 50 }, MoveHit, 0, 1},
	}
	for _, c := range cases {
		f := base
		c.f(&f)
		r := Resolve(f)
		if r.Move != c.move || r.Dealt != c.dealt || r.Taken != c.taken || r.OppHP != 50-c.dealt || r.HP != 50-c.taken {
			t.Errorf("%s: %+v", c.name, r)
		}
	}
}

func TestRageFillsWithRightAnswersAndIsSpentOnTheSpecial(t *testing.T) {
	f := Fight{Atk: 5, OppAtk: 5, HP: 50, OppHP: 99, Allowed: 10 * time.Second, Elapsed: 8 * time.Second, Right: true, RageStat: 1}
	f.Rage, f.Combo = 0, 0
	r := Resolve(f)
	if r.Rage != 25 || r.Combo != 1 {
		t.Fatalf("one right: %+v", r)
	}
	f.Rage, f.Combo = 25, 2
	if r = Resolve(f); r.Rage != 25+25+ComboBonus || r.Combo != 3 {
		t.Fatalf("a combo: %+v", r)
	}
	f.Rage, f.Combo = 95, 3
	if r = Resolve(f); r.Rage != RageFull {
		t.Fatalf("capped: %+v", r)
	}
	f.Rage, f.Special = RageFull, true
	if r = Resolve(f); r.Move != MoveSpecial || r.Rage != 0 {
		t.Fatalf("spent: %+v", r)
	}
	f.Right = false
	if r = Resolve(f); r.Rage != RageFull/2 || r.Combo != 0 {
		t.Fatalf("armed and missed: %+v", r)
	}
}

func TestTimeToAnswerAndTheBigAttack(t *testing.T) {
	o, _ := Floor(8) // TimeDelta 2
	if got := AnswerSeconds(10, o, AskMeaning, false, false); got != 8 {
		t.Fatalf("got %d", got)
	}
	if got := AnswerSeconds(10, o, AskScramble, false, false); got != 14 {
		t.Fatalf("scramble %d", got)
	}
	if got := AnswerSeconds(10, o, AskGrammar, false, false); got != 8+GrammarExtra {
		t.Errorf("a grammar question gives %d seconds", got)
	}
	if got := AnswerSeconds(3, o, AskMeaning, false, false); got != MinSeconds {
		t.Fatalf("floor %d", got)
	}
	if got := AnswerSeconds(10, o, AskListen, true, false); got != 5 {
		t.Fatalf("block %d", got)
	}
	if IsTelegraph(4, o) || !IsTelegraph(5, o) || !IsTelegraph(10, o) {
		t.Fatal("every fifth turn")
	}
	boss, _ := Floor(5)
	if !IsTelegraph(3, boss) {
		t.Fatal("a boss every third")
	}
}

func TestEnergyComesBackByTheHour(t *testing.T) {
	at := time.Date(2026, 11, 22, 8, 0, 0, 0, time.UTC)
	if e, next := Energy(2, at, at.Add(90*time.Minute)); e != 3 || !next.Equal(at.Add(2*time.Hour)) {
		t.Fatalf("%d %v", e, next)
	}
	if e, next := Energy(4, at, at.Add(5*time.Hour)); e != EnergyMax || !next.IsZero() {
		t.Fatalf("full: %d %v", e, next)
	}
	// Spent while full: the hour starts now.
	e, saved := SetEnergy(EnergyMax, at, at.Add(time.Hour), 4)
	if e != 4 || !saved.Equal(at.Add(time.Hour)) {
		t.Fatalf("spent from full: %d %v", e, saved)
	}
	// Spent mid-hour: the hour under way is kept.
	e, saved = SetEnergy(2, at, at.Add(90*time.Minute), 2)
	if e != 2 || !saved.Equal(at.Add(time.Hour)) {
		t.Fatalf("spent mid-hour: %d %v", e, saved)
	}
}

func TestExperienceRaisesTheLevel(t *testing.T) {
	if l, x := AddXP(1, 80, 30); l != 2 || x != 10 {
		t.Fatalf("%d %d", l, x)
	}
	if l, x := AddXP(1, 0, 100+200+50); l != 3 || x != 50 {
		t.Fatalf("%d %d", l, x)
	}
}

func TestEachSkillDoesItsOwnThing(t *testing.T) {
	armed := Fight{Atk: 10, Def: 2, OppAtk: 8, OppDef: 3, HP: 30, MaxHP: 60, OppHP: 100, Rage: RageFull,
		// Halfway through the time, where a skill hits at its plain strength.
		Special: true, Right: true, Allowed: 10 * time.Second, Elapsed: 5 * time.Second}
	cases := []struct {
		skill             string
		tier              int
		dealt, healed, hp int
		shield, focus     int
	}{
		{SkillCrit, 0, 35 - 3, 0, 30, 0, 0},
		{SkillCombo, 0, (20 - 3) + (15 - 3), 0, 30, 0, 0},
		{SkillDrain, 0, 25 - 3, 11, 41, 0, 0},
		{SkillHeal, 0, 20 - 3, 18, 48, 0, 0},
		{SkillStun, 0, 20 - 3, 0, 30, 1, 0},
		{SkillFocus, 0, 25 - 3, 0, 30, 0, FocusTurns},
		// Stronger up the tiers: a legendary crit is 30% harder.
		{SkillCrit, 3, 46 - 3, 0, 30, 0, 0},
		{"", 0, 30 - 3, 0, 30, 0, 0},
	}
	for _, c := range cases {
		f := armed
		f.Skill, f.Tier = c.skill, c.tier
		r := Resolve(f)
		if r.Move != MoveSpecial || r.Dealt != c.dealt || r.Healed != c.healed || r.HP != c.hp ||
			r.Shield != c.shield || r.Focus != c.focus || r.Rage != 0 || r.Skill != c.skill {
			t.Errorf("%s tier %d: %+v", c.skill, c.tier, r)
		}
	}
}

func TestAHealNeverGoesPastFullHealth(t *testing.T) {
	r := Resolve(Fight{Atk: 10, OppHP: 100, HP: 55, MaxHP: 60, Rage: RageFull, Special: true, Right: true, Skill: SkillHeal})
	if r.HP != 60 || r.Healed != 5 {
		t.Fatalf("%+v", r)
	}
}

func TestAStunShrugsOffTheNextHitOnly(t *testing.T) {
	wrong := Fight{Atk: 10, Def: 2, OppAtk: 8, OppDef: 3, HP: 30, OppHP: 50, Shield: 1}
	r := Resolve(wrong)
	if r.Move != MoveHit || r.Taken != 0 || !r.Shielded || r.Shield != 0 || r.HP != 30 {
		t.Fatalf("stunned: %+v", r)
	}
	// A right answer keeps it for later.
	right := wrong
	right.Right = true
	if r := Resolve(right); r.Shield != 1 || r.Shielded {
		t.Fatalf("kept: %+v", r)
	}
	// Missing a block while stunned costs nothing either.
	block := wrong
	block.Block = true
	if r := Resolve(block); r.Taken != 0 || !r.Shielded {
		t.Fatalf("block: %+v", r)
	}
	wrong.Shield = 0
	if r := Resolve(wrong); r.Taken != 6 || r.Shielded {
		t.Fatalf("not stunned: %+v", r)
	}
}

func TestFocusGivesMoreTime(t *testing.T) {
	o, _ := Floor(1)
	if AnswerSeconds(10, o, AskMeaning, false, true) != AnswerSeconds(10, o, AskMeaning, false, false)+FocusSeconds {
		t.Fatal("focus adds seconds")
	}
}

func TestTheLaterTheAnswerTheLessItHitsAndTheMoreItIsHitBack(t *testing.T) {
	base := Fight{Atk: 20, OppAtk: 20, HP: 100, OppHP: 100, Right: true, Allowed: 10 * time.Second}
	last := Result{Dealt: 1 << 30}
	for e := 0; e <= 10; e++ {
		f := base
		f.Elapsed = time.Duration(e) * time.Second
		r := Resolve(f)
		if r.Dealt > last.Dealt || r.Taken < last.Taken {
			t.Fatalf("at %ds: %+v after %+v", e, r, last)
		}
		if (e <= 3) != (r.Taken == 0) || r.Countered != (r.Taken > 0) || r.Speed != 100-10*e {
			t.Fatalf("at %ds: %+v", e, r)
		}
		last = r
	}
	if Swing(0) != 1.6 || math.Abs(Swing(1)-0.6) > 1e-9 || Counter(0.3) != 0 || math.Abs(Counter(1)-0.7) > 1e-9 {
		t.Fatal("the curves")
	}
}

func TestASkillLandsHarderTheSoonerItComes(t *testing.T) {
	f := Fight{Atk: 10, OppHP: 100, HP: 50, MaxHP: 50, Rage: RageFull, Special: true, Right: true, Skill: SkillCrit, Allowed: 10 * time.Second}
	quick := Resolve(f)
	f.Elapsed = 10 * time.Second
	slow := Resolve(f)
	// 3.5 × 1.3 at once, 3.5 × 0.7 at the buzzer; and a skill is never hit back.
	if quick.Dealt != 46 || slow.Dealt != 25 || quick.Taken != 0 || slow.Taken != 0 {
		t.Fatalf("quick %+v, slow %+v", quick, slow)
	}
}

func TestAStunShrugsOffACounterToo(t *testing.T) {
	r := Resolve(Fight{Atk: 10, OppAtk: 20, HP: 50, OppHP: 50, Right: true, Shield: 1, Allowed: 10 * time.Second, Elapsed: 10 * time.Second})
	if r.Taken != 0 || !r.Shielded || r.Shield != 0 || r.HP != 50 {
		t.Fatalf("%+v", r)
	}
}

func TestTheUltimateIsReadyInTroubleOrOnARun(t *testing.T) {
	cases := []struct {
		hp, max, combo int
		used, want     bool
	}{
		{30, 100, 0, false, true},
		{31, 100, 0, false, false},
		{100, 100, 5, false, true},
		{100, 100, 4, false, false},
		{10, 100, 9, true, false},
		{0, 0, 0, false, false},
	}
	for _, c := range cases {
		if got := UltimateReady(c.hp, c.max, c.combo, c.used); got != c.want {
			t.Errorf("%+v: %v", c, got)
		}
	}
}

func TestTheUltimateIsTheSkillTwiceOver(t *testing.T) {
	base := Fight{
		Atk: 10, Def: 2, OppAtk: 9, OppDef: 1, Rage: 40, Right: true,
		HP: 20, MaxHP: 100, OppHP: 500, Skill: SkillCrit, Allowed: 10 * time.Second,
	}
	special := base
	special.Rage, special.Special = RageFull, true
	s := Resolve(special)
	ult := base
	ult.Ultimate = true
	u := Resolve(ult)
	if u.Move != MoveUltimate || u.Skill != SkillCrit || u.Dealt != times(s.Dealt, UltimatePower) || u.Wasted {
		t.Fatalf("ultimate %+v against special %+v", u, s)
	}
	if u.Rage <= base.Rage {
		t.Fatalf("an ultimate still fills the rage: %d", u.Rage)
	}

	// A heal twice over still stops at the most health there is.
	heal := ult
	heal.Skill, heal.HP = SkillHeal, 90
	if h := Resolve(heal); h.HP != 100 || h.Healed > 10 {
		t.Fatalf("heal: %+v", h)
	}

	// A big attack coming is struck down with it.
	block := ult
	block.Block = true
	if b := Resolve(block); b.Move != MoveUltimate || b.Taken != 0 {
		t.Fatalf("on a big attack: %+v", b)
	}

	// Wrong: spent for nothing, and the opponent hits.
	wrong := ult
	wrong.Right = false
	if w := Resolve(wrong); w.Move != MoveHit || !w.Wasted || w.Taken == 0 || w.Dealt != 0 {
		t.Fatalf("wasted: %+v", w)
	}
}

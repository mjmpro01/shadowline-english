package store

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shadowline/server/internal/arena"
)

// The week's boss: one fighter every learner takes on together, its health
// shared. Each fight is a few questions; the damage it does goes into the
// pool when it ends. Once the week is over, everyone who hit it is paid.

var (
	// ErrBossTired is a fourth fight with the boss in a day.
	ErrBossTired = errors.New("no more fights with the boss today")
	// ErrBossDefeated is a fight with a boss that has already fallen.
	ErrBossDefeated = errors.New("the week's boss has fallen")
)

// BossHitter is one learner on the boss's damage board.
type BossHitter struct {
	Rank   int    `json:"rank"`
	Name   string `json:"name"`
	Damage int    `json:"damage"`
	IsYou  bool   `json:"isYou"`
}

// WorldBossView is the week's boss as a learner sees it.
type WorldBossView struct {
	Week      string          `json:"week"`
	EndsAt    time.Time       `json:"endsAt"`
	Character arena.Character `json:"character"`
	HPMax     int             `json:"hpMax"`
	HP        int             `json:"hp"`
	Defeated  bool            `json:"defeated"`
	// What this learner did to it, and the fights they have left today.
	MyDamage    int          `json:"myDamage"`
	FightsToday int          `json:"fightsToday"`
	FightsLeft  int          `json:"fightsLeft"`
	ActiveDuel  *int64       `json:"activeDuel"`
	Board       []BossHitter `json:"board"`
	// You is the learner's own row when they are not in the top ten.
	You *BossHitter `json:"you"`
	// Last week's boss: whether it fell, and what this learner was paid.
	LastWeek *BossLastWeek `json:"lastWeek"`
}

// BossLastWeek is how last week's boss went for one learner.
type BossLastWeek struct {
	Character arena.Character `json:"character"`
	Defeated  bool            `json:"defeated"`
	Coins     int             `json:"coins"`
}

// ensureBoss puts up the week's boss if it is not there yet: as strong as the
// Arena was busy the week before.
func ensureBoss(ctx context.Context, q reader, week time.Time) error {
	var active int
	if err := q.QueryRow(ctx, `select count(distinct user_id)::int from duels where started_at >= $1 and started_at < $2`,
		week.AddDate(0, 0, -7), week).Scan(&active); err != nil {
		return err
	}
	day := week.Format(dayLayout)
	var ignored int
	err := q.QueryRow(ctx, `
		insert into world_bosses (week, character, hp_max) values ($1::date, $2, $3)
		on conflict (week) do nothing returning 1`,
		day, arena.WorldBossCharacter(day).ID, arena.WorldBossHP(active)).Scan(&ignored)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	return err
}

// bossWeek is the week a boss duel's opponent belongs to.
func bossWeek(o arena.Opponent) string {
	return strings.TrimPrefix(o.ID, "worldboss:")
}

// withBoss fills in a boss duel's view the boss's shared health, less what
// this duel has done so far.
func withBoss(ctx context.Context, q reader, v *DuelView) error {
	if v == nil || v.Kind != "boss" {
		return nil
	}
	var hpMax, damage int
	err := q.QueryRow(ctx, `select hp_max, damage from world_bosses where week = $1::date`, bossWeek(v.Opponent)).
		Scan(&hpMax, &damage)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	v.BossHPMax = hpMax
	pending := 0
	if v.State == "active" {
		pending = v.BossDamage
	}
	v.BossHP = max(0, hpMax-damage-pending)
	return nil
}

// bossFightsToday is how many times the learner has taken the boss on today.
func bossFightsToday(ctx context.Context, q reader, user uuid.UUID, now time.Time) (int, error) {
	_, start, end := VietnamDay(now)
	var n int
	err := q.QueryRow(ctx, `select count(*)::int from duels where user_id = $1 and kind = 'boss'
		and started_at >= $2 and started_at < $3`, user, start, end).Scan(&n)
	return n, err
}

// WorldBossOf is the week's boss for one learner, putting it up if need be.
func (s *Store) WorldBossOf(ctx context.Context, user uuid.UUID, now time.Time) (WorldBossView, error) {
	if err := s.SettleWorldBosses(ctx, now); err != nil {
		return WorldBossView{}, err
	}
	start, end := WeekOf(now)
	if err := ensureBoss(ctx, s.pool, start); err != nil {
		return WorldBossView{}, err
	}
	week := start.Format(dayLayout)
	out := WorldBossView{Week: week, EndsAt: end, Board: []BossHitter{}}
	var character string
	var defeated *time.Time
	var damage int
	if err := s.pool.QueryRow(ctx, `select character, hp_max, damage, defeated_at from world_bosses where week = $1::date`, week).
		Scan(&character, &out.HPMax, &damage, &defeated); err != nil {
		return out, err
	}
	out.Character = characterOf(character)
	out.HP, out.Defeated = max(0, out.HPMax-damage), defeated != nil

	var err error
	if out.FightsToday, err = bossFightsToday(ctx, s.pool, user, now); err != nil {
		return out, err
	}
	out.FightsLeft = max(0, arena.BossFightsPerDay-out.FightsToday)
	var active int64
	if err := s.pool.QueryRow(ctx, `select id from duels where user_id = $1 and state = 'active'`, user).Scan(&active); err == nil {
		out.ActiveDuel = &active
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return out, err
	}

	rows, err := s.pool.Query(ctx, `
		select rank::int, name, damage, is_you from (
		  select rank() over (order by h.damage desc, h.last_at) as rank,
		         f.name, h.damage, h.user_id = $2 as is_you
		  from world_boss_hits h join fighters f on f.user_id = h.user_id
		  where h.week = $1::date and h.damage > 0
		) r order by rank`, week, user)
	if err != nil {
		return out, err
	}
	all, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (BossHitter, error) {
		var b BossHitter
		err := r.Scan(&b.Rank, &b.Name, &b.Damage, &b.IsYou)
		return b, err
	})
	if err != nil {
		return out, err
	}
	for i, b := range all {
		if b.IsYou {
			out.MyDamage = b.Damage
			if i >= 10 {
				you := b
				out.You = &you
			}
		}
		if i < 10 {
			out.Board = append(out.Board, b)
		}
	}

	last := start.AddDate(0, 0, -7).Format(dayLayout)
	var lw BossLastWeek
	var lastChar string
	var lastDefeated *time.Time
	err = s.pool.QueryRow(ctx, `
		select b.character, b.defeated_at, coalesce((select coins from world_boss_awards a where a.week = b.week and a.user_id = $2), 0)
		from world_bosses b where b.week = $1::date`, last, user).Scan(&lastChar, &lastDefeated, &lw.Coins)
	if err == nil {
		lw.Character, lw.Defeated = characterOf(lastChar), lastDefeated != nil
		out.LastWeek = &lw
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return out, err
	}
	return out, nil
}

// StartBossDuel takes the week's boss on: three times a day, while it stands.
func (s *Store) StartBossDuel(ctx context.Context, user uuid.UUID, now time.Time) (DuelView, error) {
	var view DuelView
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		f, err := lockFighter(ctx, tx, user)
		if err != nil {
			return err
		}
		if d, err := activeDuel(ctx, tx, user); err != nil || d != nil {
			if d != nil {
				view = d.view()
				return withBoss(ctx, tx, &view)
			}
			return err
		}
		fights, err := bossFightsToday(ctx, tx, user, now)
		if err != nil {
			return err
		}
		if fights >= arena.BossFightsPerDay {
			return ErrBossTired
		}
		start, _ := WeekOf(now)
		if err := ensureBoss(ctx, tx, start); err != nil {
			return err
		}
		week := start.Format(dayLayout)
		var character string
		var defeated bool
		if err := tx.QueryRow(ctx, `select character, defeated_at is not null from world_bosses where week = $1::date`, week).
			Scan(&character, &defeated); err != nil {
			return err
		}
		if defeated {
			return ErrBossDefeated
		}
		view, err = s.openDuel(ctx, tx, user, f, "boss", 0, arena.BossOpponent(characterOf(character), week), nil, false, now)
		if err != nil {
			return err
		}
		return withBoss(ctx, tx, &view)
	})
	return view, err
}

// bossFinish ends a fight with the week's boss: its damage goes into the
// shared pool (which may fell it), the learner's own tally, and experience.
func (s *Store) bossFinish(ctx context.Context, tx pgx.Tx, user uuid.UUID, d *duelRow, f fighterRow) error {
	d.state = "won"
	if d.hp <= 0 {
		d.state = "lost"
	}
	dealt := d.oppMax - d.oppHP
	week := bossWeek(d.opponent)
	if _, err := tx.Exec(ctx, `
		update world_bosses set
		  defeated_at = case when defeated_at is null and damage + $2 >= hp_max then now() else defeated_at end,
		  damage = least(hp_max, damage + $2)
		where week = $1::date`, week, dealt); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		insert into world_boss_hits (week, user_id, damage, fights) values ($1::date, $2, $3, 1)
		on conflict (week, user_id) do update set damage = world_boss_hits.damage + excluded.damage,
		  fights = world_boss_hits.fights + 1, last_at = now()`, week, user, dealt); err != nil {
		return err
	}
	d.xp = arena.BossXP
	level, xp := arena.AddXP(f.level, f.xp, d.xp)
	d.levelUp = level > f.level
	_, err := tx.Exec(ctx, `update fighters set level = $2, xp = $3 where user_id = $1`, user, level, xp)
	return err
}

// SettleWorldBosses pays for the weeks whose boss is behind them: everyone
// who hit it, the three who hit it hardest more if it fell. Once each.
func (s *Store) SettleWorldBosses(ctx context.Context, now time.Time) error {
	current, _ := WeekOf(now)
	return s.inTx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtext('shadowline.worldboss.settle'))`); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `select week::text, defeated_at is not null from world_bosses
			where settled_at is null and week < $1::date order by week`, current.Format(dayLayout))
		if err != nil {
			return err
		}
		type pending struct {
			week     string
			defeated bool
		}
		weeks, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (pending, error) {
			var p pending
			err := r.Scan(&p.week, &p.defeated)
			return p, err
		})
		if err != nil {
			return err
		}
		for _, w := range weeks {
			rows, err := tx.Query(ctx, `select user_id, row_number() over (order by damage desc, last_at)::int
				from world_boss_hits where week = $1::date and damage > 0`, w.week)
			if err != nil {
				return err
			}
			type hitter struct {
				user uuid.UUID
				rank int
			}
			hitters, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (hitter, error) {
				var h hitter
				err := r.Scan(&h.user, &h.rank)
				return h, err
			})
			if err != nil {
				return err
			}
			for _, h := range hitters {
				coins := arena.BossReward(w.defeated, h.rank)
				if err := credit(ctx, tx, h.user, "world_boss", w.week, coins); err != nil {
					return err
				}
				if _, err := tx.Exec(ctx, `insert into world_boss_awards (week, user_id, rank, coins) values ($1::date, $2, $3, $4)`,
					w.week, h.user, h.rank, coins); err != nil {
					return err
				}
			}
			if _, err := tx.Exec(ctx, `update world_bosses set settled_at = now() where week = $1::date`, w.week); err != nil {
				return err
			}
		}
		return nil
	})
}

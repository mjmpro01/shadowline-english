package store

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shadowline/server/internal/cases"
	"github.com/shadowline/server/internal/escape"
)

// Thoát khỏi phòng: rooms to read a way out of, and how far a learner is. What
// opens a lock, what is behind it, and the Vietnamese stay here until then.

// ErrNoLock is a lock the learner cannot see, or a thing without one.
var ErrNoLock = errors.New("there is no such lock to open here")

// RoomCard is a room in the list.
type RoomCard struct {
	ID    string      `json:"id"`
	Level string      `json:"level"`
	Icon  string      `json:"icon"`
	Title escape.Text `json:"title"`
	// Opened and Locks are how far the learner is.
	Opened int `json:"opened"`
	Locks  int `json:"locks"`
	// Stars is how it was left, null while inside.
	Stars *int `json:"stars"`
}

// RoomList is every room, and whether today's coins are earned.
type RoomList struct {
	Rooms []RoomCard `json:"rooms"`
	Paid  bool       `json:"paid"`
	Coins int        `json:"coins"`
}

// LockView is a lock as a learner may see it now.
type LockView struct {
	Kind string      `json:"kind"`
	Ask  escape.Text `json:"ask"`
	// Length is how many digits or letters it takes.
	Length  int      `json:"length"`
	Options []string `json:"options,omitempty"`
	Open    bool     `json:"open"`
	// Hints are the ones taken; the last of them tells the answer.
	Hints []escape.Text `json:"hints"`
	// Answer and Why once it is open.
	Answer string       `json:"answer,omitempty"`
	Why    *escape.Text `json:"why,omitempty"`
}

// ThingView is something in the room the learner has got to.
type ThingView struct {
	ID   string        `json:"id"`
	Icon string        `json:"icon"`
	Name escape.Text   `json:"name"`
	Text []escape.Text `json:"text"`
	Lock *LockView     `json:"lock,omitempty"`
}

// RoomView is a room as a learner may see it now.
type RoomView struct {
	RoomCard
	Scene  []escape.Text `json:"scene"`
	Words  []cases.Word  `json:"words"`
	Things []ThingView   `json:"things"`
	Misses int           `json:"misses"`
	// Hints is how many were taken, of MaxHints for each lock.
	Hints    int `json:"hints"`
	MaxHints int `json:"maxHints"`
	// Next is a room not left yet, to go on to.
	Next string `json:"next"`
}

type roomFile struct {
	opened, hints []string
	misses        int
	stars         *int
}

func roomFiles(ctx context.Context, q interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}, user uuid.UUID) (map[string]roomFile, error) {
	rows, err := q.Query(ctx, `select room_id, opened, hints, misses, stars from escapes where user_id = $1`, user)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := map[string]roomFile{}
	for rows.Next() {
		var id string
		var f roomFile
		if err := rows.Scan(&id, &f.opened, &f.hints, &f.misses, &f.stars); err != nil {
			return nil, err
		}
		out[id] = f
	}
	return out, rows.Err()
}

func cardOf(r escape.Room, f roomFile) RoomCard {
	c := RoomCard{ID: r.ID, Level: r.Level, Icon: r.Icon, Title: r.Title, Opened: len(f.opened), Stars: f.stars}
	for _, t := range r.Things {
		if t.Lock != nil {
			c.Locks++
		}
	}
	return c
}

func viewRoom(r escape.Room, files map[string]roomFile) RoomView {
	f := files[r.ID]
	out := f.stars != nil
	// The Vietnamese comes once the learner is out.
	read := func(in ...escape.Text) []escape.Text {
		if out {
			return in
		}
		return english(in)
	}
	v := RoomView{RoomCard: cardOf(r, f), Scene: read(r.Scene...), Words: r.Words, Misses: f.misses, Hints: len(f.hints), MaxHints: escape.Hints}
	for _, t := range r.Seen(f.opened) {
		x := ThingView{ID: t.ID, Icon: t.Icon, Name: read(t.Name)[0], Text: read(t.Text...)}
		if l := t.Lock; l != nil {
			x.Lock = &LockView{Kind: l.Kind, Ask: read(l.Ask)[0], Options: l.Options, Open: slices.Contains(f.opened, t.ID), Hints: []escape.Text{}}
			if l.Kind != "pick" {
				x.Lock.Length = len(l.Answer)
			}
			for _, id := range f.hints {
				if id == t.ID {
					x.Lock.Hints = append(x.Lock.Hints, []escape.Text{l.Hint, l.Why}[len(x.Lock.Hints)])
				}
			}
			if x.Lock.Open {
				x.Lock.Answer, x.Lock.Why = l.Answer, &l.Why
			}
		}
		v.Things = append(v.Things, x)
	}
	// The next one not left after this, or else the first.
	at := slices.IndexFunc(escape.All, func(o escape.Room) bool { return o.ID == r.ID })
	for i := 1; i < len(escape.All); i++ {
		if o := escape.All[(at+i)%len(escape.All)]; files[o.ID].stars == nil {
			v.Next = o.ID
			break
		}
	}
	return v
}

const roomPaidToday = `select exists (select 1 from escapes where user_id = $1 and out_at >= $2 and out_at < $3)`

// Rooms is every room, and how far the learner is in each.
func (s *Store) Rooms(ctx context.Context, user uuid.UUID, now time.Time) (RoomList, error) {
	out := RoomList{Rooms: []RoomCard{}, Coins: activityPoints[ActGame]}
	files, err := roomFiles(ctx, s.pool, user)
	if err != nil {
		return out, err
	}
	for _, r := range escape.All {
		out.Rooms = append(out.Rooms, cardOf(r, files[r.ID]))
	}
	_, start, end := VietnamDay(now)
	err = s.pool.QueryRow(ctx, roomPaidToday, user, start, end).Scan(&out.Paid)
	return out, err
}

// Room is one room, as far as the learner has got.
func (s *Store) Room(ctx context.Context, user uuid.UUID, id string) (RoomView, error) {
	r, ok := escape.ByID(id)
	if !ok {
		return RoomView{}, ErrNotFound
	}
	files, err := roomFiles(ctx, s.pool, user)
	if err != nil {
		return RoomView{}, err
	}
	return viewRoom(r, files), nil
}

// RoomMove is what trying a lock came to.
type RoomMove struct {
	Right bool     `json:"right"`
	Coins int      `json:"coins"`
	Room  RoomView `json:"room"`
}

// OpenLock tries an answer on a lock. One open already stays open, and costs
// nothing to try again.
func (s *Store) OpenLock(ctx context.Context, user uuid.UUID, id, lock, answer string, now time.Time) (RoomMove, error) {
	var out RoomMove
	view, err := s.moveInRoom(ctx, user, id, lock, func(tx pgx.Tx, l *escape.Lock, f *roomFile) (*time.Time, error) {
		if slices.Contains(f.opened, lock) {
			out.Right = true
			return nil, nil
		}
		if out.Right = l.Opens(answer); !out.Right {
			f.misses++
			return nil, nil
		}
		f.opened = append(f.opened, lock)
		if lock != escape.Door {
			return nil, nil
		}
		stars := escape.Stars(f.misses + len(f.hints))
		f.stars = &stars
		_, start, end := VietnamDay(now)
		var paid bool
		if err := tx.QueryRow(ctx, roomPaidToday, user, start, end).Scan(&paid); err != nil {
			return nil, err
		}
		if !paid {
			out.Coins = activityPoints[ActGame]
		}
		return &now, nil
	})
	out.Room = view
	return out, err
}

// HintLock gives the next hint for a lock. have is how many the learner's page
// shows for it, so that one asked for twice costs one.
func (s *Store) HintLock(ctx context.Context, user uuid.UUID, id, lock string, have int) (RoomView, error) {
	return s.moveInRoom(ctx, user, id, lock, func(_ pgx.Tx, _ *escape.Lock, f *roomFile) (*time.Time, error) {
		taken := 0
		for _, h := range f.hints {
			if h == lock {
				taken++
			}
		}
		if taken == have && taken < escape.Hints && !slices.Contains(f.opened, lock) {
			f.hints = append(f.hints, lock)
		}
		return nil, nil
	})
}

// moveInRoom does something at a lock the learner can see, and keeps it. move
// gives the time the learner got out, if that was it.
func (s *Store) moveInRoom(ctx context.Context, user uuid.UUID, id, lock string, move func(pgx.Tx, *escape.Lock, *roomFile) (*time.Time, error)) (RoomView, error) {
	var out RoomView
	r, ok := escape.ByID(id)
	if !ok {
		return out, ErrNotFound
	}
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		// One of a learner's games at a time, so a day pays once.
		if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtext('game' || $1::text))`, user); err != nil {
			return err
		}
		files, err := roomFiles(ctx, tx, user)
		if err != nil {
			return err
		}
		f := files[id]
		l := r.Lock(lock, f.opened)
		if l == nil {
			return ErrNoLock
		}
		at, err := move(tx, l, &f)
		if err != nil {
			return err
		}
		files[id] = f
		out = viewRoom(r, files)
		_, err = tx.Exec(ctx, `
			insert into escapes (user_id, room_id, opened, hints, misses, stars, out_at)
			values ($1, $2, coalesce($3::text[], '{}'), coalesce($4::text[], '{}'), $5, $6, $7)
			on conflict (user_id, room_id) do update set opened = excluded.opened, hints = excluded.hints,
				misses = excluded.misses, stars = excluded.stars, out_at = coalesce(excluded.out_at, escapes.out_at)`,
			user, id, f.opened, f.hints, f.misses, f.stars, at)
		return err
	})
	return out, err
}

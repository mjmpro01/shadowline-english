package store

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/shadowline/server/internal/arena"
	"github.com/shadowline/server/internal/cases"
)

// Thám tử: mysteries to read, and how a learner did at each. The answer and
// the Vietnamese stay here until the case is closed.

var (
	// ErrCaseClosed is an accusation in a case solved or given up already.
	ErrCaseClosed = errors.New("that case is closed")
	// ErrCaseStale is an accusation sent twice, or from an old page.
	ErrCaseStale = errors.New("that try was made already")
	// ErrAccusation names a line or a clue the case has not.
	ErrAccusation = errors.New("an accusation is one of the case's lines and one of its clues")
)

// CaseCard is a case in the list.
type CaseCard struct {
	ID    string     `json:"id"`
	Level string     `json:"level"`
	Stage string     `json:"stage"`
	Title cases.Text `json:"title"`
	// Stars is how it was solved, 0 for closed unsolved, null while open.
	Stars *int `json:"stars"`
}

// CaseList is every case, and whether today's coins are earned.
type CaseList struct {
	Cases []CaseCard `json:"cases"`
	Paid  bool       `json:"paid"`
	Coins int        `json:"coins"`
}

// CaseSuspect is a suspect and the character they are drawn as.
type CaseSuspect struct {
	cases.Suspect
	Look arena.Character `json:"look"`
}

// CaseView is a case as a learner may see it now.
type CaseView struct {
	ID       string        `json:"id"`
	Level    string        `json:"level"`
	Stage    string        `json:"stage"`
	Title    cases.Text    `json:"title"`
	Scene    []cases.Text  `json:"scene"`
	Suspects []CaseSuspect `json:"suspects"`
	Clues    []cases.Text  `json:"clues"`
	Words    []cases.Word  `json:"words"`
	Misses   int           `json:"misses"`
	Tries    int           `json:"tries"`
	Stars    *int          `json:"stars"`
	// Liar is the suspect to look at, told before the last try.
	Liar *int `json:"liar"`
	// Answer and Why once it is closed.
	Answer *cases.Accusation `json:"answer"`
	Why    *cases.Text       `json:"why"`
	// Next is a case still open, to go on to.
	Next string `json:"next"`
}

type caseFile struct {
	misses int
	stars  *int
}

func caseFiles(ctx context.Context, q interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}, user uuid.UUID) (map[string]caseFile, error) {
	rows, err := q.Query(ctx, `select case_id, misses, stars from case_files where user_id = $1`, user)
	if err != nil {
		return nil, err
	}
	out := map[string]caseFile{}
	var id string
	var f caseFile
	_, err = pgx.ForEachRow(rows, []any{&id, &f.misses, &f.stars}, func() error {
		out[id] = f
		return nil
	})
	return out, err
}

func english(in []cases.Text) []cases.Text {
	out := slices.Clone(in)
	for i := range out {
		out[i].Vi = ""
	}
	return out
}

func viewCase(c cases.Case, files map[string]caseFile) CaseView {
	f := files[c.ID]
	v := CaseView{ID: c.ID, Level: c.Level, Stage: c.Stage, Title: c.Title, Scene: c.Scene, Clues: c.Clues,
		Words: c.Words, Misses: f.misses, Tries: cases.Tries, Stars: f.stars}
	for _, s := range c.Suspects {
		look, _ := s.Look()
		if f.stars == nil {
			s.Lines = english(s.Lines)
		}
		v.Suspects = append(v.Suspects, CaseSuspect{Suspect: s, Look: look})
	}
	if f.stars == nil {
		v.Scene, v.Clues = english(c.Scene), english(c.Clues)
		if f.misses == cases.Tries-1 {
			v.Liar = &c.Answer.Suspect
		}
	} else {
		v.Answer, v.Why = &c.Answer, &c.Why
	}
	// The next one open after this, or else the first.
	at := slices.IndexFunc(cases.All, func(o cases.Case) bool { return o.ID == c.ID })
	for i := 1; i < len(cases.All); i++ {
		if o := cases.All[(at+i)%len(cases.All)]; files[o.ID].stars == nil {
			v.Next = o.ID
			break
		}
	}
	return v
}

const casePaidToday = `select exists (select 1 from case_files where user_id = $1 and stars > 0 and closed_at >= $2 and closed_at < $3)`

// Cases is every case, and how the learner did.
func (s *Store) Cases(ctx context.Context, user uuid.UUID, now time.Time) (CaseList, error) {
	out := CaseList{Cases: []CaseCard{}, Coins: activityPoints[ActGame]}
	files, err := caseFiles(ctx, s.pool, user)
	if err != nil {
		return out, err
	}
	for _, c := range cases.All {
		out.Cases = append(out.Cases, CaseCard{ID: c.ID, Level: c.Level, Stage: c.Stage, Title: c.Title, Stars: files[c.ID].stars})
	}
	_, start, end := VietnamDay(now)
	err = s.pool.QueryRow(ctx, casePaidToday, user, start, end).Scan(&out.Paid)
	return out, err
}

// Case is one case to read.
func (s *Store) Case(ctx context.Context, user uuid.UUID, id string) (CaseView, error) {
	c, ok := cases.ByID(id)
	if !ok {
		return CaseView{}, ErrNotFound
	}
	files, err := caseFiles(ctx, s.pool, user)
	if err != nil {
		return CaseView{}, err
	}
	return viewCase(c, files), nil
}

// CaseVerdict is what an accusation came to.
type CaseVerdict struct {
	Right bool `json:"right"`
	// Liar is the right suspect accused, whatever the line and the clue.
	Liar  bool     `json:"liar"`
	Coins int      `json:"coins"`
	Case  CaseView `json:"case"`
}

// Accuse judges a line and the clue against it. misses is how many tries the
// learner's page had seen fail, so that one sent twice costs one.
func (s *Store) Accuse(ctx context.Context, user uuid.UUID, id string, a cases.Accusation, misses int, now time.Time) (CaseVerdict, error) {
	var out CaseVerdict
	c, ok := cases.ByID(id)
	if !ok {
		return out, ErrNotFound
	}
	if !c.Fits(a) {
		return out, ErrAccusation
	}
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		// One of a learner's games at a time, so a day pays once.
		if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtext('game' || $1::text))`, user); err != nil {
			return err
		}
		files, err := caseFiles(ctx, tx, user)
		if err != nil {
			return err
		}
		f := files[id]
		if f.stars != nil {
			return ErrCaseClosed
		}
		if misses != f.misses {
			return ErrCaseStale
		}
		out.Right, out.Liar = a == c.Answer, a.Suspect == c.Answer.Suspect
		var closed *time.Time
		if out.Right {
			stars := cases.Tries - f.misses
			f.stars, closed = &stars, &now
			_, start, end := VietnamDay(now)
			var paid bool
			if err := tx.QueryRow(ctx, casePaidToday, user, start, end).Scan(&paid); err != nil {
				return err
			}
			if !paid {
				out.Coins = activityPoints[ActGame]
			}
		} else if f.misses++; f.misses == cases.Tries {
			none := 0
			f.stars, closed = &none, &now
		}
		files[id] = f
		out.Case = viewCase(c, files)
		_, err = tx.Exec(ctx, `
			insert into case_files (user_id, case_id, misses, stars, closed_at) values ($1, $2, $3, $4, $5)
			on conflict (user_id, case_id) do update set misses = excluded.misses, stars = excluded.stars, closed_at = excluded.closed_at`,
			user, id, f.misses, f.stars, closed)
		return err
	})
	return out, err
}

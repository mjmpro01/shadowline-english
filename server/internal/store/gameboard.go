package store

import (
	"context"
	"math"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// The games' weekly board: each learner's best play of the week in each game,
// added up. Playing more only helps by playing better, or playing another game.

// GameBoardRow is one learner on it.
type GameBoardRow struct {
	Rank   int       `json:"rank"`
	UserID uuid.UUID `json:"userId"`
	Name   string    `json:"name"`
	Points int       `json:"points"`
	// Games is how many of the games they have points from.
	Games int  `json:"games"`
	IsYou bool `json:"isYou"`
}

// GameBoard is the week so far.
type GameBoard struct {
	Week string `json:"week"`
	// DaysLeft is the days until it ends, today counted: 1 on a Sunday.
	DaysLeft int            `json:"daysLeft"`
	Rows     []GameBoardRow `json:"rows"`
	// You is the viewer when they are on the board but below the rows shown.
	You      *GameBoardRow  `json:"you"`
	LastWeek []GameBoardRow `json:"lastWeek"`
	// Weights is what a score is worth at each level, in hundredths.
	Weights map[string]int `json:"weights"`
}

// GameBoard is the week now falls in: its top `limit`, the viewer below them if
// they are further down, and last week's top three.
func (s *Store) GameBoard(ctx context.Context, viewer uuid.UUID, limit int, now time.Time) (GameBoard, error) {
	start, end := WeekOf(now)
	out := GameBoard{
		Week: start.Format(dayLayout), DaysLeft: int(math.Ceil(end.Sub(now).Hours() / 24)),
		Rows: []GameBoardRow{}, LastWeek: []GameBoardRow{}, Weights: GameWeight,
	}
	week, err := s.rankedGames(ctx, viewer, limit, start, end)
	if err != nil {
		return out, err
	}
	for _, r := range week {
		if r.Rank <= limit {
			out.Rows = append(out.Rows, r)
		} else {
			you := r
			out.You = &you
		}
	}
	last, err := s.rankedGames(ctx, uuid.Nil, 3, start.AddDate(0, 0, -7), start)
	for _, r := range last {
		r.IsYou = r.UserID == viewer
		out.LastWeek = append(out.LastWeek, r)
	}
	return out, err
}

// rankedGames is a week's top `limit` and the viewer. Of two with the same
// points, whoever got there first is ahead.
func (s *Store) rankedGames(ctx context.Context, viewer uuid.UUID, limit int, start, end time.Time) ([]GameBoardRow, error) {
	rows, err := s.pool.Query(ctx, `
		with best as (
			select distinct on (user_id, game) user_id, points, at from game_plays
			where points > 0 and at >= $1 and at < $2
			order by user_id, game, points desc, at
		), totals as (
			select user_id, sum(points)::int as points, count(*)::int as games, max(at) as last from best group by user_id
		), ranked as (
			select (row_number() over (order by points desc, last, user_id))::int as rank, * from totals
		)
		select r.rank, r.user_id, coalesce(nullif(u.name, ''), split_part(u.email, '@', 1)), r.points, r.games, r.user_id = $4
		from ranked r join users u on u.id = r.user_id
		where r.rank <= $3 or r.user_id = $4 order by r.rank`, start, end, limit, viewer)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[GameBoardRow])
}

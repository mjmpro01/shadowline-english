package store

import (
	"context"
	"encoding/json"
	"errors"
	"math/rand/v2"
	"time"

	"github.com/google/uuid"

	"github.com/shadowline/server/internal/db"
)

// The placement test: a block of questions for each stage, Zero first, that
// stops at the first block answered below PlacementPass. That stage is the
// one to start at; every block passed means Hero. The questions are made in
// the app from a few words and lines of each stage, as a lesson's are.

// PlacementPass is the share of a block, in percent, that moves the test on.
const PlacementPass = 75

// Per stage, the words and lines the test draws its questions from.
const (
	placementWords = 8
	placementLines = 4
)

// ErrBadPlacement is a set of scores that is not a test as the app gives it.
var ErrBadPlacement = errors.New("placement scores are 0 to 100, for stages in order from the first")

// PlacementStageMaterial is one stage's material for the test.
type PlacementStageMaterial struct {
	ID      string           `json:"id"`
	Level   string           `json:"level"`
	Title   db.PathText      `json:"title"`
	Entries []PathLessonWord `json:"entries"`
	Lines   []db.PathLine    `json:"lines"`
	// Bank are grammar questions of the stage's level; none for Zero.
	Bank []PathBank `json:"bank"`
}

// placementStages is the stages with lessons, in order.
func (s *Store) placementStages(ctx context.Context) ([]PlacementStageMaterial, error) {
	rows, err := s.pool.Query(ctx, `
		select st.id, st.level, st.title_vi, st.title_en from path_stages st
		where exists (select 1 from path_lessons l where l.stage_id = st.id)
		order by st.position`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []PlacementStageMaterial
	for rows.Next() {
		var m PlacementStageMaterial
		if err := rows.Scan(&m.ID, &m.Level, &m.Title.Vi, &m.Title.En); err != nil {
			return nil, err
		}
		out = append(out, m)
	}
	return out, rows.Err()
}

// Placement is the test's material: for each stage with lessons, a few of its
// words and lines, drawn afresh each time.
func (s *Store) Placement(ctx context.Context) ([]PlacementStageMaterial, error) {
	stages, err := s.placementStages(ctx)
	if err != nil {
		return nil, err
	}
	for i := range stages {
		entries, lines, _, err := s.stageMaterial(ctx, stages[i].ID)
		if err != nil {
			return nil, err
		}
		if stages[i].Bank, err = s.BankPick(ctx, BankPickQuery{Level: BankLevel(stages[i].Level), N: placementBank}); err != nil {
			return nil, err
		}
		rand.Shuffle(len(entries), func(a, b int) { entries[a], entries[b] = entries[b], entries[a] })
		rand.Shuffle(len(lines), func(a, b int) { lines[a], lines[b] = lines[b], lines[a] })
		stages[i].Entries = entries[:min(placementWords, len(entries))]
		stages[i].Lines = lines[:min(placementLines, len(lines))]
	}
	return stages, nil
}

// PlacementStage is the stage a test recommends: the first, in order, whose
// block scored below PlacementPass; the last when every one passed. scores
// must hold the stages from the first, without a gap, as the test stops.
func PlacementStage(order []string, scores map[string]int) (string, error) {
	if len(order) == 0 || len(scores) == 0 || len(scores) > len(order) {
		return "", ErrBadPlacement
	}
	for i, id := range order {
		score, ok := scores[id]
		if !ok {
			// The test only stops at a failed block, so a stage left out after
			// passed ones is not a test the app gave.
			return "", ErrBadPlacement
		}
		if score < 0 || score > 100 {
			return "", ErrBadPlacement
		}
		if score < PlacementPass {
			if len(scores) != i+1 {
				return "", ErrBadPlacement
			}
			return id, nil
		}
	}
	return order[len(order)-1], nil
}

// SavePlacement records a test taken and returns the stage it recommends. It
// does not set where the learner starts: they confirm that themselves.
func (s *Store) SavePlacement(ctx context.Context, user uuid.UUID, scores map[string]int, now time.Time) (string, error) {
	stages, err := s.placementStages(ctx)
	if err != nil {
		return "", err
	}
	order := make([]string, len(stages))
	for i, st := range stages {
		order[i] = st.ID
	}
	stage, err := PlacementStage(order, scores)
	if err != nil {
		return "", err
	}
	raw, err := json.Marshal(scores)
	if err != nil {
		return "", err
	}
	_, err = s.pool.Exec(ctx, `insert into path_placements (user_id, taken_at, scores, recommended) values ($1, $2, $3, $4)`,
		user, now, raw, stage)
	return stage, err
}

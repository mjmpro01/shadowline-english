package db

import (
	"bytes"
	"context"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
)

// The learning path, zero to hero: its stages and lessons, written for
// Shadowline and kept in the repository as a file anyone can review. See
// docs/path.md.
//
//go:embed data/path.json
var pathJSON []byte

const pathMigration = "00059_path"

// PathText is a text in both of the app's languages.
type PathText struct {
	Vi string `json:"vi"`
	En string `json:"en"`
}

// PathWord is a word a lesson teaches: one of the word bank's, named by
// itself, or one given here in full (a basic the bank leaves out).
type PathWord struct {
	Word      string `json:"word"`
	MeaningVi string `json:"meaningVi,omitempty"`
	Example   string `json:"example,omitempty"`
	ExampleVi string `json:"exampleVi,omitempty"`
}

// UnmarshalJSON takes either "word" or {"word": …, "meaningVi": …}.
func (w *PathWord) UnmarshalJSON(b []byte) error {
	if len(b) > 0 && b[0] == '"' {
		return json.Unmarshal(b, &w.Word)
	}
	type plain PathWord
	return json.Unmarshal(b, (*plain)(w))
}

// Inline is whether the word is given here rather than in the word bank.
func (w PathWord) Inline() bool { return w.MeaningVi != "" }

// PathLine is one line of a lesson's dialogue.
type PathLine struct {
	Speaker string `json:"speaker"`
	En      string `json:"en"`
	Vi      string `json:"vi"`
}

// PathLesson is one lesson: words, a short note, a dialogue to hear and say,
// lines to write down, then a quiz made from all of it.
type PathLesson struct {
	ID    string   `json:"id"`
	Title PathText `json:"title"`
	Topic string   `json:"topic"`
	// Tags are the bank's grammar tags the lesson teaches, for its bank
	// questions; none for a lesson about how something is said.
	Tags  []string   `json:"tags,omitempty"`
	Words []PathWord `json:"words"`
	// Tip is a short note in Vietnamese, in Markdown: grammar, or how
	// something is said.
	Tip      string `json:"tip"`
	Dialogue struct {
		Title string     `json:"title"`
		Lines []PathLine `json:"lines"`
	} `json:"dialogue"`
	// Dictation are the dialogue's lines to write down, by index.
	Dictation []int `json:"dictation"`
}

// PathStage is one stage of the path: a level's worth of lessons.
type PathStage struct {
	ID      string       `json:"id"`
	Level   string       `json:"level"`
	Title   PathText     `json:"title"`
	About   PathText     `json:"about"`
	Lessons []PathLesson `json:"lessons"`
}

// PathFile is the whole path.
type PathFile struct {
	Stages []PathStage `json:"stages"`
}

// PathContent is the embedded path, for tests.
func PathContent() []byte { return pathJSON }

// ParsePath reads the path file, refusing what a lesson cannot be played
// with: duplicate ids, a lesson with no words or dialogue, a dictation line
// that is not there.
func ParsePath(raw []byte) (PathFile, error) {
	var f PathFile
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&f); err != nil {
		return f, fmt.Errorf("path.json: %w", err)
	}
	if len(f.Stages) == 0 {
		return f, errors.New("path.json: no stages")
	}
	seen := map[string]bool{}
	for _, s := range f.Stages {
		if s.ID == "" || seen[s.ID] {
			return f, fmt.Errorf("path.json: stage id %q missing or repeated", s.ID)
		}
		seen[s.ID] = true
		if s.Title.Vi == "" || s.Title.En == "" {
			return f, fmt.Errorf("path.json: stage %s has no title", s.ID)
		}
		for _, l := range s.Lessons {
			if l.ID == "" || seen[l.ID] {
				return f, fmt.Errorf("path.json: lesson id %q missing or repeated", l.ID)
			}
			seen[l.ID] = true
			switch {
			case l.Title.Vi == "" || l.Title.En == "":
				return f, fmt.Errorf("path.json: %s has no title", l.ID)
			case len(l.Words) == 0:
				return f, fmt.Errorf("path.json: %s has no words", l.ID)
			case strings.TrimSpace(l.Tip) == "":
				return f, fmt.Errorf("path.json: %s has no tip", l.ID)
			case len(l.Dialogue.Lines) < 2:
				return f, fmt.Errorf("path.json: %s has no dialogue", l.ID)
			}
			for _, w := range l.Words {
				if strings.TrimSpace(w.Word) == "" {
					return f, fmt.Errorf("path.json: %s has an empty word", l.ID)
				}
			}
			for _, d := range l.Dictation {
				if d < 0 || d >= len(l.Dialogue.Lines) {
					return f, fmt.Errorf("path.json: %s dictates line %d of %d", l.ID, d, len(l.Dialogue.Lines))
				}
			}
		}
	}
	return f, nil
}

func seedPath(ctx context.Context, pool *pgxpool.Pool) error {
	_, err := SeedPath(ctx, pool, pathJSON)
	return err
}

// SeedPath makes the path tables hold exactly the stages and lessons of raw,
// once per version of the file (its hash is kept in schema_migrations). A
// lesson removed from the file takes the learners' passes at it with it.
func SeedPath(ctx context.Context, pool *pgxpool.Pool, raw []byte) (bool, error) {
	sum := sha256.Sum256(raw)
	marker := pathMigration + ":" + hex.EncodeToString(sum[:])[:8]
	f, err := ParsePath(raw)
	if err != nil {
		return false, err
	}

	tx, err := pool.Begin(ctx)
	if err != nil {
		return false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtext('path'))`); err != nil {
		return false, err
	}
	tag, err := tx.Exec(ctx, `insert into schema_migrations (name) values ($1) on conflict do nothing`, marker)
	if err != nil {
		return false, err
	}
	if tag.RowsAffected() == 0 {
		return false, nil
	}

	stages := make([]string, 0, len(f.Stages))
	var lessons []string
	for i, s := range f.Stages {
		stages = append(stages, s.ID)
		if _, err := tx.Exec(ctx, `
			insert into path_stages (id, position, level, title_vi, title_en, about_vi, about_en)
			values ($1, $2, $3, $4, $5, $6, $7)
			on conflict (id) do update set position = excluded.position, level = excluded.level,
			  title_vi = excluded.title_vi, title_en = excluded.title_en,
			  about_vi = excluded.about_vi, about_en = excluded.about_en`,
			s.ID, i+1, s.Level, s.Title.Vi, s.Title.En, s.About.Vi, s.About.En); err != nil {
			return false, err
		}
		for j, l := range s.Lessons {
			lessons = append(lessons, l.ID)
			content, err := json.Marshal(l)
			if err != nil {
				return false, err
			}
			if _, err := tx.Exec(ctx, `
				insert into path_lessons (id, stage_id, position, content) values ($1, $2, $3, $4)
				on conflict (id) do update set stage_id = excluded.stage_id, position = excluded.position,
				  content = excluded.content`, l.ID, s.ID, j+1, content); err != nil {
				return false, err
			}
		}
	}
	if _, err := tx.Exec(ctx, `delete from path_lessons where not (id = any($1))`, lessons); err != nil {
		return false, err
	}
	if _, err := tx.Exec(ctx, `delete from path_stages where not (id = any($1))`, stages); err != nil {
		return false, err
	}
	return true, tx.Commit(ctx)
}

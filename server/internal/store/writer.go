package store

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// WriterSettings are how the writer agent is set up.
type WriterSettings struct {
	Enabled     bool      `json:"enabled"`
	PerWeek     int       `json:"perWeek"`
	PublishDays []int     `json:"publishDays"`
	PublishHour int       `json:"publishHour"`
	AutoPublish bool      `json:"autoPublish"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

// ErrBadWriterSettings is a setting the writer cannot use.
type ErrBadWriterSettings struct{ Why string }

func (e ErrBadWriterSettings) Error() string { return e.Why }

func (s *Store) WriterSettings(ctx context.Context) (WriterSettings, error) {
	var w WriterSettings
	err := s.pool.QueryRow(ctx, `select enabled, per_week, publish_days, publish_hour, auto_publish, updated_at
		from writer_settings`).Scan(&w.Enabled, &w.PerWeek, &w.PublishDays, &w.PublishHour, &w.AutoPublish, &w.UpdatedAt)
	return w, err
}

func (s *Store) SaveWriterSettings(ctx context.Context, w WriterSettings) (WriterSettings, error) {
	if w.PerWeek < 1 || w.PerWeek > 3 {
		return w, ErrBadWriterSettings{"one to three articles a week"}
	}
	if w.PublishHour < 0 || w.PublishHour > 23 {
		return w, ErrBadWriterSettings{"the hour is 0 to 23"}
	}
	seen := map[int]bool{}
	days := []int{}
	for _, d := range w.PublishDays {
		if d < 1 || d > 7 {
			return w, ErrBadWriterSettings{"days are 1 (Monday) to 7 (Sunday)"}
		}
		if !seen[d] {
			seen[d] = true
			days = append(days, d)
		}
	}
	if len(days) == 0 {
		return w, ErrBadWriterSettings{"choose at least one day"}
	}
	_, err := s.pool.Exec(ctx, `update writer_settings set enabled = $1, per_week = $2, publish_days = $3,
		publish_hour = $4, auto_publish = $5, updated_at = now()`, w.Enabled, w.PerWeek, days, w.PublishHour, w.AutoPublish)
	if err != nil {
		return w, err
	}
	return s.WriterSettings(ctx)
}

// WriterRun is one go of the writer.
type WriterRun struct {
	ID               int64      `json:"id"`
	Slot             *time.Time `json:"slot"`
	Trigger          string     `json:"trigger"`
	Status           string     `json:"status"`
	TopicID          *uuid.UUID `json:"topicId"`
	TopicTitle       string     `json:"topicTitle"`
	ArticlePair      *uuid.UUID `json:"articlePair"`
	Issues           []string   `json:"issues"`
	Error            string     `json:"error"`
	PromptTokens     int        `json:"promptTokens"`
	CompletionTokens int        `json:"completionTokens"`
	StartedAt        time.Time  `json:"startedAt"`
	FinishedAt       *time.Time `json:"finishedAt"`
}

// ErrSlotTaken is a slot that has been written already, or is being.
var ErrSlotTaken = errors.New("this slot has been written already")

// StartWriterRun records that the writer has begun. A scheduled slot is
// claimed once: a second start for it is ErrSlotTaken.
func (s *Store) StartWriterRun(ctx context.Context, slot *time.Time, trigger string, now time.Time) (int64, error) {
	var day any
	if slot != nil {
		day = slot.Format("2006-01-02")
	}
	var id int64
	err := s.pool.QueryRow(ctx, `insert into writer_runs (slot, trigger, started_at) values ($1, $2, $3) returning id`,
		day, trigger, now).Scan(&id)
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return 0, ErrSlotTaken
	}
	return id, err
}

// FinishWriterRun records how a run ended.
func (s *Store) FinishWriterRun(ctx context.Context, r WriterRun, now time.Time) error {
	if r.Issues == nil {
		r.Issues = []string{}
	}
	issues, _ := json.Marshal(r.Issues)
	_, err := s.pool.Exec(ctx, `update writer_runs set status = $2, topic_id = $3, topic_title = $4, article_pair = $5,
		issues = $6, error = $7, prompt_tokens = $8, completion_tokens = $9, finished_at = $10 where id = $1`,
		r.ID, r.Status, r.TopicID, r.TopicTitle, r.ArticlePair, issues, r.Error, r.PromptTokens, r.CompletionTokens, now)
	return err
}

// WriterRuns are the latest runs, newest first.
func (s *Store) WriterRuns(ctx context.Context, limit int) ([]WriterRun, error) {
	rows, err := s.pool.Query(ctx, `select id, slot, trigger, status, topic_id, topic_title, article_pair, issues, error,
		prompt_tokens, completion_tokens, started_at, finished_at from writer_runs order by started_at desc, id desc limit $1`, limit)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (WriterRun, error) {
		var w WriterRun
		var issues []byte
		err := r.Scan(&w.ID, &w.Slot, &w.Trigger, &w.Status, &w.TopicID, &w.TopicTitle, &w.ArticlePair, &issues, &w.Error,
			&w.PromptTokens, &w.CompletionTokens, &w.StartedAt, &w.FinishedAt)
		if err == nil {
			err = json.Unmarshal(issues, &w.Issues)
		}
		return w, err
	})
}

// WriterTokensSince is what the writer has spent since a time.
func (s *Store) WriterTokensSince(ctx context.Context, since time.Time) (int, error) {
	var n int
	err := s.pool.QueryRow(ctx, `select coalesce(sum(prompt_tokens + completion_tokens), 0) from writer_runs
		where started_at >= $1`, since).Scan(&n)
	return n, err
}

// SlotWritten says whether a scheduled day has been written, or is being.
func (s *Store) SlotWritten(ctx context.Context, slot time.Time) (bool, error) {
	var done bool
	err := s.pool.QueryRow(ctx, `select exists (select 1 from writer_runs where slot = $1 and status <> 'failed')`,
		slot.Format("2006-01-02")).Scan(&done)
	return done, err
}

// SlotFailures is how many times a scheduled day has failed.
func (s *Store) SlotFailures(ctx context.Context, slot time.Time) (int, error) {
	var n int
	err := s.pool.QueryRow(ctx, `select count(*) from writer_runs where slot = $1 and status = 'failed'`,
		slot.Format("2006-01-02")).Scan(&n)
	return n, err
}

// AgentPublishedSince is how many article pairs the agent has published since
// a time.
func (s *Store) AgentPublishedSince(ctx context.Context, since time.Time) (int, error) {
	var n int
	err := s.pool.QueryRow(ctx, `select count(distinct pair_id) from articles
		where source = 'agent' and status = 'published' and published_at >= $1`, since).Scan(&n)
	return n, err
}

// WriterLock is held while the writer writes, so two runs never write at once.
func (s *Store) WriterLock(ctx context.Context) (release func(), ok bool, err error) {
	conn, err := s.pool.Acquire(ctx)
	if err != nil {
		return nil, false, err
	}
	if err := conn.QueryRow(ctx, `select pg_try_advisory_lock(hashtext('writer'))`).Scan(&ok); err != nil || !ok {
		conn.Release()
		return nil, false, err
	}
	return func() {
		_, _ = conn.Exec(context.WithoutCancel(ctx), `select pg_advisory_unlock(hashtext('writer'))`)
		conn.Release()
	}, true, nil
}

// TopicCandidate is a topic the writer could write about.
type TopicCandidate struct {
	ID      uuid.UUID
	Key     string
	Lang    string
	Title   string
	Samples []string
}

// WriterTopics are the topics to write about, best first: pinned, then new
// by score; none that failed to be written in the last month.
func (s *Store) WriterTopics(ctx context.Context, limit int, now time.Time) ([]TopicCandidate, error) {
	rows, err := s.pool.Query(ctx, `
		select t.id, t.key, t.lang, t.title,
		       coalesce((select array_agg(q.text order by q.score + q.comments + q.impressions desc)
		                 from (select * from questions q where q.topic_id = t.id
		                       order by q.score + q.comments + q.impressions desc limit 6) q), '{}')
		from question_topics t
		where t.state in ('pinned', 'new') and t.questions > 0
		  and not exists (select 1 from writer_runs r where r.topic_id = t.id and r.status = 'failed'
		                  and r.started_at > $2)
		order by (t.state = 'pinned') desc, t.score desc, t.id
		limit $1`, limit, now.AddDate(0, -1, 0))
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (TopicCandidate, error) {
		var t TopicCandidate
		return t, r.Scan(&t.ID, &t.Key, &t.Lang, &t.Title, &t.Samples)
	})
}

// WrittenTopicTitles are the titles of topics the writer has taken, so a
// fallback topic is not written twice.
func (s *Store) WrittenTopicTitles(ctx context.Context) ([]string, error) {
	rows, err := s.pool.Query(ctx, `select distinct topic_title from writer_runs where status in ('published', 'draft')`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

// PublishedLinks are the published articles in a language, for an article to
// link to.
func (s *Store) PublishedLinks(ctx context.Context, lang string, limit int) ([]Article, error) {
	return s.articles(ctx, `select `+articleColumns+` from articles where lang = $1 and status = 'published'
		order by published_at desc limit $2`, lang, limit)
}

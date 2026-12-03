package store

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// QuestionIn is a question as a source gave it, for UpsertQuestions.
type QuestionIn struct {
	Source, ExternalID, Text, Lang, URL         string
	Score, Comments, Views, Impressions, Clicks int
	Position                                    float64
}

// UpsertQuestions keeps questions, refreshing the counts and last_seen of
// ones seen before. It says how many were new.
func (s *Store) UpsertQuestions(ctx context.Context, in []QuestionIn, now time.Time) (int, error) {
	if len(in) == 0 {
		return 0, nil
	}
	batch := &pgx.Batch{}
	for _, q := range in {
		batch.Queue(`
			insert into questions (source, external_id, text, lang, url, score, comments, views, impressions, clicks,
			                       position, first_seen, last_seen)
			values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)
			on conflict (source, external_id) do update set
			  text = excluded.text, url = excluded.url, score = excluded.score, comments = excluded.comments,
			  views = excluded.views, impressions = excluded.impressions, clicks = excluded.clicks,
			  position = excluded.position, last_seen = excluded.last_seen
			returning (xmax = 0)`,
			q.Source, q.ExternalID, q.Text, q.Lang, q.URL, q.Score, q.Comments, q.Views, q.Impressions, q.Clicks,
			q.Position, now)
	}
	res := s.pool.SendBatch(ctx, batch)
	defer res.Close()
	added := 0
	for range in {
		var inserted bool
		if err := res.QueryRow().Scan(&inserted); err != nil {
			return added, err
		}
		if inserted {
			added++
		}
	}
	return added, res.Close()
}

// UnsortedQuestion is a question not yet in a topic.
type UnsortedQuestion struct {
	ID         uuid.UUID
	Text, Lang string
}

// UnsortedQuestions are the questions that have no topic yet.
func (s *Store) UnsortedQuestions(ctx context.Context) ([]UnsortedQuestion, error) {
	rows, err := s.pool.Query(ctx, `select id, text, lang from questions where topic_id is null order by first_seen, id`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (UnsortedQuestion, error) {
		var q UnsortedQuestion
		return q, r.Scan(&q.ID, &q.Text, &q.Lang)
	})
}

// TopicKey is a topic's id and signature.
type TopicKey struct {
	ID   uuid.UUID
	Key  string
	Lang string
}

// TopicKeys are every topic's signature, for new questions to be matched to.
func (s *Store) TopicKeys(ctx context.Context) ([]TopicKey, error) {
	rows, err := s.pool.Query(ctx, `select id, key, lang from question_topics`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (TopicKey, error) {
		var k TopicKey
		return k, r.Scan(&k.ID, &k.Key, &k.Lang)
	})
}

// EnsureTopic is the topic with this signature, made with this title if there
// is none.
func (s *Store) EnsureTopic(ctx context.Context, lang, key, title string) (uuid.UUID, error) {
	var id uuid.UUID
	err := s.pool.QueryRow(ctx, `
		insert into question_topics (lang, key, title) values ($1, $2, $3)
		on conflict (lang, key) do update set updated_at = question_topics.updated_at
		returning id`, lang, key, title).Scan(&id)
	return id, err
}

// AssignQuestion puts a question in a topic.
func (s *Store) AssignQuestion(ctx context.Context, question, topic uuid.UUID) error {
	_, err := s.pool.Exec(ctx, `update questions set topic_id = $2 where id = $1`, question, topic)
	return err
}

// ScoredQuestion is what a topic's score is worked out from.
type ScoredQuestion struct {
	TopicID                                     uuid.UUID
	Source, Text                                string
	Score, Comments, Views, Impressions, Clicks int
	LastSeen                                    time.Time
}

// QuestionsToScore are every question in a topic.
func (s *Store) QuestionsToScore(ctx context.Context) ([]ScoredQuestion, error) {
	rows, err := s.pool.Query(ctx, `
		select topic_id, source, text, score, comments, views, impressions, clicks, last_seen
		from questions where topic_id is not null`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (ScoredQuestion, error) {
		var q ScoredQuestion
		return q, r.Scan(&q.TopicID, &q.Source, &q.Text, &q.Score, &q.Comments, &q.Views, &q.Impressions, &q.Clicks, &q.LastSeen)
	})
}

// TopicScore is a topic's standing after a gather.
type TopicScore struct {
	ID        uuid.UUID
	Score     float64
	Questions int
	Title     string
}

// SetTopicScores writes topics' scores, counts and titles.
func (s *Store) SetTopicScores(ctx context.Context, scores []TopicScore) error {
	batch := &pgx.Batch{}
	for _, t := range scores {
		batch.Queue(`update question_topics set score = $2, questions = $3, title = $4,
			updated_at = case when score <> $2 or questions <> $3 then now() else updated_at end
			where id = $1`, t.ID, t.Score, t.Questions, t.Title)
	}
	return s.pool.SendBatch(ctx, batch).Close()
}

// QuestionsLock is held while questions are gathered and sorted, so two runs
// never make the same topic twice. ok is false when another run holds it.
func (s *Store) QuestionsLock(ctx context.Context) (release func(), ok bool, err error) {
	conn, err := s.pool.Acquire(ctx)
	if err != nil {
		return nil, false, err
	}
	if err := conn.QueryRow(ctx, `select pg_try_advisory_lock(hashtext('questions'))`).Scan(&ok); err != nil || !ok {
		conn.Release()
		return nil, false, err
	}
	return func() {
		_, _ = conn.Exec(context.WithoutCancel(ctx), `select pg_advisory_unlock(hashtext('questions'))`)
		conn.Release()
	}, true, nil
}

// QuestionRun is how one gather went for one source.
type QuestionRun struct {
	Source  string    `json:"source"`
	RanAt   time.Time `json:"ranAt"`
	OK      bool      `json:"ok"`
	Fetched int       `json:"fetched"`
	Added   int       `json:"added"`
	Error   string    `json:"error"`
}

// RecordQuestionRun keeps how a gather went.
func (s *Store) RecordQuestionRun(ctx context.Context, r QuestionRun) error {
	_, err := s.pool.Exec(ctx, `insert into question_runs (source, ran_at, ok, fetched, added, error)
		values ($1, $2, $3, $4, $5, $6)`, r.Source, r.RanAt, r.OK, r.Fetched, r.Added, r.Error)
	return err
}

// LastQuestionRuns is each source's latest run.
func (s *Store) LastQuestionRuns(ctx context.Context) (map[string]QuestionRun, error) {
	rows, err := s.pool.Query(ctx, `
		select distinct on (source) source, ran_at, ok, fetched, added, error
		from question_runs order by source, ran_at desc`)
	if err != nil {
		return nil, err
	}
	runs, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (QuestionRun, error) {
		var q QuestionRun
		return q, r.Scan(&q.Source, &q.RanAt, &q.OK, &q.Fetched, &q.Added, &q.Error)
	})
	out := map[string]QuestionRun{}
	for _, r := range runs {
		out[r.Source] = r
	}
	return out, err
}

// LastGood is when a source last ran without an error; zero for never.
func (s *Store) LastGood(ctx context.Context, source string) (time.Time, error) {
	var at *time.Time
	err := s.pool.QueryRow(ctx, `select max(ran_at) from question_runs where source = $1 and ok`, source).Scan(&at)
	if err != nil || at == nil {
		return time.Time{}, err
	}
	return *at, nil
}

// LastGather is when anything was last gathered; zero for never.
func (s *Store) LastGather(ctx context.Context) (time.Time, error) {
	var at *time.Time
	err := s.pool.QueryRow(ctx, `select max(ran_at) from question_runs where source <> 'manual'`).Scan(&at)
	if err != nil || at == nil {
		return time.Time{}, err
	}
	return *at, nil
}

// A Topic is questions that ask the same thing, as the console lists them.
type Topic struct {
	ID          uuid.UUID        `json:"id"`
	Key         string           `json:"key"`
	Lang        string           `json:"lang"`
	Title       string           `json:"title"`
	State       string           `json:"state"`
	Score       float64          `json:"score"`
	Questions   int              `json:"questions"`
	ArticlePair *uuid.UUID       `json:"articlePair"`
	Sources     []string         `json:"sources"`
	Samples     []QuestionSample `json:"samples"`
	UpdatedAt   time.Time        `json:"updatedAt"`
}

// A QuestionSample is one of a topic's questions.
type QuestionSample struct {
	Source      string `json:"source"`
	Text        string `json:"text"`
	URL         string `json:"url"`
	Score       int    `json:"score"`
	Comments    int    `json:"comments"`
	Impressions int    `json:"impressions"`
}

// TopicStates are what an admin can say about a topic.
var TopicStates = map[string]bool{"new": true, "pinned": true, "skipped": true, "used": true}

// ListTopics is a page of topics, pinned first and then by score, with up to
// five of each one's questions. Empty lang or state means any.
func (s *Store) ListTopics(ctx context.Context, lang, state string, limit, offset int) ([]Topic, bool, error) {
	rows, err := s.pool.Query(ctx, `
		select t.id, t.key, t.lang, t.title, t.state, t.score, t.questions, t.article_pair, t.updated_at,
		       coalesce((select array_agg(distinct q.source order by q.source) from questions q where q.topic_id = t.id), '{}'),
		       coalesce((select jsonb_agg(x) from (
		         select q.source, q.text, q.url, q.score, q.comments, q.impressions from questions q
		         where q.topic_id = t.id
		         order by q.score + q.comments + q.impressions desc, q.last_seen desc limit 5) x), '[]')
		from question_topics t
		where ($1 = '' or t.lang = $1) and ($2 = '' or t.state = $2) and t.questions > 0
		order by (t.state = 'pinned') desc, t.score desc, t.id
		limit $3 offset $4`, lang, state, limit+1, offset)
	if err != nil {
		return nil, false, err
	}
	got, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (Topic, error) {
		var t Topic
		var samples []QuestionSample
		err := r.Scan(&t.ID, &t.Key, &t.Lang, &t.Title, &t.State, &t.Score, &t.Questions, &t.ArticlePair, &t.UpdatedAt,
			&t.Sources, &samples)
		t.Samples = samples
		return t, err
	})
	if err != nil {
		return nil, false, err
	}
	if len(got) > limit {
		return got[:limit], true, nil
	}
	return got, false, nil
}

// SetTopicState says what to do with a topic; an article pair says which
// article answered it.
func (s *Store) SetTopicState(ctx context.Context, id uuid.UUID, state string, articlePair *uuid.UUID) (Topic, error) {
	if !TopicStates[state] {
		return Topic{}, ErrBadArticle{"a topic is new, pinned, skipped or used"}
	}
	tag, err := s.pool.Exec(ctx, `update question_topics set state = $2,
		article_pair = coalesce($3, article_pair), updated_at = now() where id = $1`, id, state, articlePair)
	if err != nil {
		return Topic{}, err
	}
	if tag.RowsAffected() == 0 {
		return Topic{}, ErrNotFound
	}
	var t Topic
	err = s.pool.QueryRow(ctx, `select id, key, lang, title, state, score, questions, article_pair, updated_at
		from question_topics where id = $1`, id).
		Scan(&t.ID, &t.Key, &t.Lang, &t.Title, &t.State, &t.Score, &t.Questions, &t.ArticlePair, &t.UpdatedAt)
	return t, err
}

// PublishedHeadlines are published articles' keywords and titles, to tell
// which topics the blog has answered already.
func (s *Store) PublishedHeadlines(ctx context.Context) ([]string, error) {
	rows, err := s.pool.Query(ctx, `select keyword || ' ' || title from articles where status = 'published'`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowTo[string])
}

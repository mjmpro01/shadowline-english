package store

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// The blog's public URLs, as search engines are told about them: which are
// live, which changed since they were last told, and what Google says it has
// done with each.

// IndexedURL is one public blog address.
type IndexedURL struct {
	URL            string     `json:"url"`
	Lang           string     `json:"lang"`
	ArticleID      *uuid.UUID `json:"articleId"`
	Title          string     `json:"title"`
	Live           bool       `json:"live"`
	ChangedAt      time.Time  `json:"changedAt"`
	NotifiedAt     *time.Time `json:"notifiedAt"`
	GoogleVerdict  string     `json:"googleVerdict"`
	GoogleCoverage string     `json:"googleCoverage"`
	LastCrawl      *time.Time `json:"lastCrawl"`
	InspectedAt    *time.Time `json:"inspectedAt"`
	Error          string     `json:"error"`
}

const indexedColumns = `url, lang, article_id, title, live, changed_at, notified_at, google_verdict,
	google_coverage, last_crawl, inspected_at, error`

func scanIndexed(row pgx.CollectableRow) (IndexedURL, error) {
	var u IndexedURL
	err := row.Scan(&u.URL, &u.Lang, &u.ArticleID, &u.Title, &u.Live, &u.ChangedAt, &u.NotifiedAt,
		&u.GoogleVerdict, &u.GoogleCoverage, &u.LastCrawl, &u.InspectedAt, &u.Error)
	return u, err
}

func (s *Store) indexed(ctx context.Context, sql string, args ...any) ([]IndexedURL, error) {
	rows, err := s.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanIndexed)
}

// IndexNowKey is the site's IndexNow key, made the first time it is asked for.
func (s *Store) IndexNowKey(ctx context.Context) (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	var key string
	err := s.pool.QueryRow(ctx, `
		with made as (
		  insert into indexing_settings (id, indexnow_key) values (1, $1)
		  on conflict (id) do nothing returning indexnow_key
		)
		select indexnow_key from made
		union all select indexnow_key from indexing_settings where id = 1
		limit 1`, hex.EncodeToString(b)).Scan(&key)
	return key, err
}

// IndexingLock is held while search engines are told about the blog, so two
// runs never send the same change twice. ok is false when another run holds it.
func (s *Store) IndexingLock(ctx context.Context) (release func(), ok bool, err error) {
	conn, err := s.pool.Acquire(ctx)
	if err != nil {
		return nil, false, err
	}
	if err := conn.QueryRow(ctx, `select pg_try_advisory_lock(hashtext('shadowline.indexing'))`).Scan(&ok); err != nil || !ok {
		conn.Release()
		return nil, false, err
	}
	return func() {
		_, _ = conn.Exec(context.WithoutCancel(ctx), `select pg_advisory_unlock(hashtext('shadowline.indexing'))`)
		conn.Release()
	}, true, nil
}

// SyncIndexedURLs brings the list of public URLs up to date with the
// articles: every published article and the two front pages are live; an
// address no longer published is gone. Whatever is new, came back, went, or
// was edited since search engines were last told is left pending. path gives
// an article's address on the site, origin is put in front of it.
func (s *Store) SyncIndexedURLs(ctx context.Context, origin string, path func(lang, slug string) string, now time.Time) error {
	published, err := s.AllPublishedArticles(ctx)
	if err != nil {
		return err
	}
	type want struct {
		lang, title string
		article     *uuid.UUID
		changed     time.Time
	}
	wanted := map[string]want{}
	front := map[string]time.Time{}
	for _, a := range published {
		id := a.ID
		changed := a.UpdatedAt
		if a.PublishedAt != nil && a.PublishedAt.After(changed) {
			changed = *a.PublishedAt
		}
		wanted[origin+path(a.Lang, a.Slug)] = want{lang: a.Lang, title: a.Title, article: &id, changed: changed}
		if changed.After(front[a.Lang]) {
			front[a.Lang] = changed
		}
	}
	// The front pages change whenever an article in their language does.
	for _, lang := range []string{"vi", "en"} {
		changed, ok := front[lang]
		if !ok {
			continue
		}
		wanted[origin+path(lang, "")] = want{lang: lang, title: "Blog", changed: changed}
	}

	return s.inTx(ctx, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `select url, live, notified_at from indexed_urls for update`)
		if err != nil {
			return err
		}
		type have struct {
			live     bool
			notified *time.Time
		}
		had := map[string]have{}
		for rows.Next() {
			var u string
			var h have
			if err := rows.Scan(&u, &h.live, &h.notified); err != nil {
				rows.Close()
				return err
			}
			had[u] = h
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}

		for u, w := range wanted {
			h, known := had[u]
			switch {
			case !known:
				_, err = tx.Exec(ctx, `insert into indexed_urls (url, lang, article_id, title, live, changed_at)
					values ($1, $2, $3, $4, true, $5)`, u, w.lang, w.article, w.title, now)
			case !h.live:
				_, err = tx.Exec(ctx, `update indexed_urls set live = true, lang = $2, article_id = $3, title = $4,
					changed_at = $5, notified_at = null where url = $1`, u, w.lang, w.article, w.title, now)
			case h.notified != nil && w.changed.After(*h.notified):
				_, err = tx.Exec(ctx, `update indexed_urls set title = $2, article_id = $3, changed_at = $4,
					notified_at = null where url = $1`, u, w.title, w.article, w.changed)
			default:
				_, err = tx.Exec(ctx, `update indexed_urls set title = $2, article_id = $3 where url = $1 and title <> $2`,
					u, w.title, w.article)
			}
			if err != nil {
				return err
			}
		}
		for u, h := range had {
			if _, still := wanted[u]; still || !h.live {
				continue
			}
			if _, err := tx.Exec(ctx, `update indexed_urls set live = false, changed_at = $2, notified_at = null,
				google_verdict = '', google_coverage = '' where url = $1`, u, now); err != nil {
				return err
			}
		}
		return nil
	})
}

// PendingURLs are the addresses search engines have not been told about since
// they last changed.
func (s *Store) PendingURLs(ctx context.Context) ([]IndexedURL, error) {
	return s.indexed(ctx, `select `+indexedColumns+` from indexed_urls where notified_at is null order by changed_at, url`)
}

// MarkNotified records that search engines were told about these addresses.
func (s *Store) MarkNotified(ctx context.Context, urls []string, now time.Time) error {
	_, err := s.pool.Exec(ctx, `update indexed_urls set notified_at = $2 where url = any($1)`, urls, now)
	return err
}

// ResendAllURLs leaves every live address pending, to tell search engines
// about all of them again.
func (s *Store) ResendAllURLs(ctx context.Context) error {
	_, err := s.pool.Exec(ctx, `update indexed_urls set notified_at = null where live`)
	return err
}

// RecordIndexingRun keeps how one channel went, for the console.
func (s *Store) RecordIndexingRun(ctx context.Context, channel string, ok bool, count int, errText string, now time.Time) error {
	_, err := s.pool.Exec(ctx, `insert into indexing_runs (ran_at, channel, ok, count, error) values ($1, $2, $3, $4, $5)`,
		now, channel, ok, count, errText)
	return err
}

// InspectAgain is how long Google's answer about an address is kept before
// asking again.
const InspectAgain = 72 * time.Hour

// URLsToInspect are the live addresses to ask Google about next: never asked
// first, then those it has not indexed, then the longest ago.
func (s *Store) URLsToInspect(ctx context.Context, now time.Time, limit int) ([]IndexedURL, error) {
	return s.indexed(ctx, `select `+indexedColumns+` from indexed_urls
		where live and (inspected_at is null or inspected_at < $1)
		order by inspected_at is not null, google_verdict = 'PASS', inspected_at nulls first, changed_at desc
		limit $2`, now.Add(-InspectAgain), limit)
}

// ErrNotIndexed is an address that is not one of the blog's.
var ErrNotIndexed = errors.New("not a blog address")

// SaveInspection keeps what Google said about an address.
func (s *Store) SaveInspection(ctx context.Context, url, verdict, coverage string, lastCrawl *time.Time, errText string, now time.Time) error {
	tag, err := s.pool.Exec(ctx, `update indexed_urls set google_verdict = $2, google_coverage = $3,
		last_crawl = coalesce($4, last_crawl), error = $5, inspected_at = $6 where url = $1`,
		url, verdict, coverage, lastCrawl, errText, now)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNotIndexed
	}
	return err
}

// IndexingRun is the last time a channel ran.
type IndexingRun struct {
	Channel string    `json:"channel"`
	RanAt   time.Time `json:"ranAt"`
	OK      bool      `json:"ok"`
	Count   int       `json:"count"`
	Error   string    `json:"error"`
}

// IndexingState is the blog's addresses and how each channel last went.
type IndexingState struct {
	URLs []IndexedURL  `json:"urls"`
	Runs []IndexingRun `json:"runs"`
	// InspectedToday counts Google's answers since midnight UTC, against its
	// daily quota.
	InspectedToday int `json:"inspectedToday"`
}

// IndexingStateOf is what the console shows.
func (s *Store) IndexingStateOf(ctx context.Context, now time.Time) (IndexingState, error) {
	var out IndexingState
	urls, err := s.indexed(ctx, `select `+indexedColumns+` from indexed_urls order by live desc, changed_at desc, url`)
	if err != nil {
		return out, err
	}
	out.URLs = urls
	rows, err := s.pool.Query(ctx, `
		select distinct on (channel) channel, ran_at, ok, count, error
		from indexing_runs order by channel, ran_at desc`)
	if err != nil {
		return out, err
	}
	out.Runs, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (IndexingRun, error) {
		var x IndexingRun
		err := r.Scan(&x.Channel, &x.RanAt, &x.OK, &x.Count, &x.Error)
		return x, err
	})
	if err != nil {
		return out, err
	}
	day := now.UTC().Truncate(24 * time.Hour)
	err = s.pool.QueryRow(ctx, `select count(*)::int from indexed_urls where inspected_at >= $1`, day).Scan(&out.InspectedToday)
	return out, err
}

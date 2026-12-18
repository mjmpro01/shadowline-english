package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"golang.org/x/text/unicode/norm"
)

// An Article is one language of a blog post: what the public site shows under
// /blog/ once it is published. Its other language shares PairID.
type Article struct {
	ID          uuid.UUID    `json:"id"`
	PairID      uuid.UUID    `json:"pairId"`
	Lang        string       `json:"lang"`
	Slug        string       `json:"slug"`
	Title       string       `json:"title"`
	Description string       `json:"description"`
	BodyMD      string       `json:"bodyMd"`
	FAQ         []ArticleFAQ `json:"faq"`
	Keyword     string       `json:"keyword"`
	Topic       string       `json:"topic"`
	Status      string       `json:"status"`
	Source      string       `json:"source"`
	PublishedAt *time.Time   `json:"publishedAt"`
	CreatedAt   time.Time    `json:"createdAt"`
	UpdatedAt   time.Time    `json:"updatedAt"`
}

// An ArticleFAQ is one question the article answers at its end, also given to
// search engines as an FAQ.
type ArticleFAQ struct {
	Q string `json:"q"`
	A string `json:"a"`
}

// ArticleInput is what the console sends for an article. An empty Slug is made
// from the title; a PairID links it to the other language of an article.
type ArticleInput struct {
	PairID      *uuid.UUID   `json:"pairId"`
	Lang        string       `json:"lang"`
	Slug        string       `json:"slug"`
	Title       string       `json:"title"`
	Description string       `json:"description"`
	BodyMD      string       `json:"bodyMd"`
	FAQ         []ArticleFAQ `json:"faq"`
	Keyword     string       `json:"keyword"`
	Topic       string       `json:"topic"`
}

// ErrBadArticle is an article the blog could not show; the message says why.
type ErrBadArticle struct{ Why string }

func (e ErrBadArticle) Error() string { return e.Why }

// Limits on what an article holds, so a page stays a page.
const (
	ArticleTitleMax       = 120
	ArticleDescriptionMax = 200
	ArticleBodyMax        = 100_000
	ArticleSlugMax        = 80
	ArticleFAQMax         = 12
)

var articleSlug = regexp.MustCompile(`^[a-z0-9]+(-[a-z0-9]+)*$`)

// reservedSlugs are paths of the blog itself, never an article's.
var reservedSlugs = map[string]bool{"en": true, "vi": true, "page": true, "rss-xml": true, "sitemap-xml": true}

// ArticleSlug is a URL slug from a title, Vietnamese included: "Phân biệt
// since và for" → "phan-biet-since-va-for".
func ArticleSlug(title string) string {
	s := foldedSlug(title)
	if len(s) > ArticleSlugMax {
		s = strings.Trim(s[:ArticleSlugMax], "-")
	}
	if s == "" {
		s = "bai-viet"
	}
	return s
}

// foldedSlug is a title as a slug with its Vietnamese marks taken off, so
// "Gọi đồ uống" is "goi-do-uong" rather than the letters left without them.
func foldedSlug(title string) string {
	var b strings.Builder
	for _, r := range norm.NFD.String(strings.ToLower(title)) {
		switch {
		case unicode.Is(unicode.Mn, r):
			// The tone and vowel marks, now apart from their letters.
		case r == 'đ':
			b.WriteRune('d')
		default:
			b.WriteRune(r)
		}
	}
	return strings.Trim(notSlug.ReplaceAllString(b.String(), "-"), "-")
}

// Clean trims an article and says what is wrong with it, if anything.
func (in *ArticleInput) Clean() error {
	in.Lang = strings.TrimSpace(in.Lang)
	in.Title = strings.TrimSpace(in.Title)
	in.Description = strings.TrimSpace(in.Description)
	in.BodyMD = strings.TrimSpace(in.BodyMD)
	in.Keyword = strings.TrimSpace(in.Keyword)
	in.Topic = strings.TrimSpace(in.Topic)
	in.Slug = strings.TrimSpace(strings.ToLower(in.Slug))
	if in.Lang != "vi" && in.Lang != "en" {
		return ErrBadArticle{"the language is vi or en"}
	}
	if in.Title == "" || utf8.RuneCountInString(in.Title) > ArticleTitleMax {
		return ErrBadArticle{fmt.Sprintf("a title has 1 to %d characters", ArticleTitleMax)}
	}
	if utf8.RuneCountInString(in.Description) > ArticleDescriptionMax {
		return ErrBadArticle{fmt.Sprintf("a description has at most %d characters", ArticleDescriptionMax)}
	}
	if len(in.BodyMD) > ArticleBodyMax {
		return ErrBadArticle{fmt.Sprintf("an article has at most %d characters", ArticleBodyMax)}
	}
	if in.Slug == "" {
		in.Slug = ArticleSlug(in.Title)
	}
	if len(in.Slug) > ArticleSlugMax || !articleSlug.MatchString(in.Slug) || reservedSlugs[in.Slug] {
		return ErrBadArticle{"the slug is lowercase letters, digits and dashes, like phan-biet-since-va-for"}
	}
	kept := []ArticleFAQ{}
	for _, f := range in.FAQ {
		f.Q, f.A = strings.TrimSpace(f.Q), strings.TrimSpace(f.A)
		if f.Q == "" && f.A == "" {
			continue
		}
		if f.Q == "" || f.A == "" {
			return ErrBadArticle{"each question in the FAQ needs its answer"}
		}
		kept = append(kept, f)
	}
	if len(kept) > ArticleFAQMax {
		return ErrBadArticle{fmt.Sprintf("an FAQ has at most %d questions", ArticleFAQMax)}
	}
	in.FAQ = kept
	return nil
}

// readyToPublish is what a published article must have beyond a draft's.
func readyToPublish(a Article) error {
	if a.Description == "" {
		return ErrBadArticle{"a published article needs a description: it is what search results show"}
	}
	if a.BodyMD == "" {
		return ErrBadArticle{"a published article needs a body"}
	}
	return nil
}

const articleColumns = `id, pair_id, lang, slug, title, description, body_md, faq, keyword, topic, status, source,
	published_at, created_at, updated_at`

func scanArticle(row pgx.CollectableRow) (Article, error) {
	var a Article
	var faq []byte
	if err := row.Scan(&a.ID, &a.PairID, &a.Lang, &a.Slug, &a.Title, &a.Description, &a.BodyMD, &faq,
		&a.Keyword, &a.Topic, &a.Status, &a.Source, &a.PublishedAt, &a.CreatedAt, &a.UpdatedAt); err != nil {
		return a, err
	}
	return a, json.Unmarshal(faq, &a.FAQ)
}

func (s *Store) articles(ctx context.Context, sql string, args ...any) ([]Article, error) {
	rows, err := s.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, scanArticle)
}

func (s *Store) article(ctx context.Context, sql string, args ...any) (Article, error) {
	got, err := s.articles(ctx, sql, args...)
	if err != nil {
		return Article{}, err
	}
	if len(got) == 0 {
		return Article{}, ErrNotFound
	}
	return got[0], nil
}

// articleConflict turns the two unique keys into what they mean.
func articleConflict(err error) error {
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		if strings.Contains(pg.ConstraintName, "pair") {
			return ErrBadArticle{"this article already has a version in that language"}
		}
		return ErrBadArticle{"another article in that language already has this slug"}
	}
	return err
}

// AllArticles is every article in both languages, drafts too, newest first,
// for the console.
func (s *Store) AllArticles(ctx context.Context) ([]Article, error) {
	return s.articles(ctx, `select `+articleColumns+` from articles order by updated_at desc`)
}

// ArticleByID is one article, whatever its status.
func (s *Store) ArticleByID(ctx context.Context, id uuid.UUID) (Article, error) {
	return s.article(ctx, `select `+articleColumns+` from articles where id = $1`, id)
}

// CreateArticle keeps a new draft. A pair id puts it beside the other language
// of an article that exists.
func (s *Store) CreateArticle(ctx context.Context, in ArticleInput, source string) (Article, error) {
	if err := in.Clean(); err != nil {
		return Article{}, err
	}
	if source != "agent" {
		source = "manual"
	}
	pair := uuid.New()
	if in.PairID != nil {
		var n int
		if err := s.pool.QueryRow(ctx, `select count(*) from articles where pair_id = $1`, *in.PairID).Scan(&n); err != nil {
			return Article{}, err
		}
		if n == 0 {
			return Article{}, ErrBadArticle{"the article to pair with does not exist"}
		}
		pair = *in.PairID
	}
	faq, _ := json.Marshal(in.FAQ)
	got, err := s.article(ctx, `
		insert into articles (pair_id, lang, slug, title, description, body_md, faq, keyword, topic, source)
		values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
		returning `+articleColumns,
		pair, in.Lang, in.Slug, in.Title, in.Description, in.BodyMD, faq, in.Keyword, in.Topic, source)
	if err != nil {
		return Article{}, articleConflict(err)
	}
	return got, nil
}

// UpdateArticle replaces what an article says. Its language and pair stay; a
// published article must stay publishable.
func (s *Store) UpdateArticle(ctx context.Context, id uuid.UUID, in ArticleInput) (Article, error) {
	was, err := s.ArticleByID(ctx, id)
	if err != nil {
		return Article{}, err
	}
	in.Lang = was.Lang
	if err := in.Clean(); err != nil {
		return Article{}, err
	}
	if was.Status == "published" {
		if err := readyToPublish(Article{Description: in.Description, BodyMD: in.BodyMD}); err != nil {
			return Article{}, err
		}
	}
	faq, _ := json.Marshal(in.FAQ)
	got, err := s.article(ctx, `
		update articles set slug = $2, title = $3, description = $4, body_md = $5, faq = $6, keyword = $7,
		       topic = $8, updated_at = now()
		where id = $1 returning `+articleColumns,
		id, in.Slug, in.Title, in.Description, in.BodyMD, faq, in.Keyword, in.Topic)
	if err != nil {
		return Article{}, articleConflict(err)
	}
	return got, nil
}

// PublishArticle puts an article on the site. The first publication date is
// kept when it is published again, so a page does not look newer than it is.
func (s *Store) PublishArticle(ctx context.Context, id uuid.UUID, now time.Time) (Article, error) {
	was, err := s.ArticleByID(ctx, id)
	if err != nil {
		return Article{}, err
	}
	if err := readyToPublish(was); err != nil {
		return Article{}, err
	}
	return s.article(ctx, `
		update articles set status = 'published', published_at = coalesce(published_at, $2),
		       updated_at = case when status = 'published' then updated_at else $2 end
		where id = $1 returning `+articleColumns, id, now)
}

// UnpublishArticle takes an article off the site; its address then says it is
// gone rather than that it never was.
func (s *Store) UnpublishArticle(ctx context.Context, id uuid.UUID) (Article, error) {
	return s.article(ctx, `
		update articles set status = case when status = 'draft' then 'draft' else 'unpublished' end
		where id = $1 returning `+articleColumns, id)
}

// DeleteArticle removes an article for good.
func (s *Store) DeleteArticle(ctx context.Context, id uuid.UUID) error {
	tag, err := s.pool.Exec(ctx, `delete from articles where id = $1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// ArticleBySlug is an article as the site finds it: published or taken down
// (the site says which); a draft is not found.
func (s *Store) ArticleBySlug(ctx context.Context, lang, slug string) (Article, error) {
	return s.article(ctx, `select `+articleColumns+` from articles
		where lang = $1 and slug = $2 and status in ('published', 'unpublished')`, lang, slug)
}

// ArticlePartner is the published other language of an article, if any.
func (s *Store) ArticlePartner(ctx context.Context, a Article) (*Article, error) {
	got, err := s.articles(ctx, `select `+articleColumns+` from articles
		where pair_id = $1 and lang <> $2 and status = 'published'`, a.PairID, a.Lang)
	if err != nil || len(got) == 0 {
		return nil, err
	}
	return &got[0], nil
}

// PublishedArticles is a page of one language's published articles, newest
// first, and whether there are more after it.
func (s *Store) PublishedArticles(ctx context.Context, lang string, offset, limit int) ([]Article, bool, error) {
	got, err := s.articles(ctx, `select `+articleColumns+` from articles
		where lang = $1 and status = 'published'
		order by published_at desc, id limit $2 offset $3`, lang, limit+1, offset)
	if err != nil {
		return nil, false, err
	}
	if len(got) > limit {
		return got[:limit], true, nil
	}
	return got, false, nil
}

// AllPublishedArticles is every published article in both languages, for the
// sitemap.
func (s *Store) AllPublishedArticles(ctx context.Context) ([]Article, error) {
	return s.articles(ctx, `select `+articleColumns+` from articles where status = 'published'
		order by published_at desc, id`)
}

package indexing

import (
	"context"
	"errors"
	"time"

	"github.com/shadowline/server/internal/blog"
	"github.com/shadowline/server/internal/config"
	"github.com/shadowline/server/internal/store"
)

// Indexer tells search engines about the blog's changes.
type Indexer struct {
	Store *store.Store
	// Origin is the public site, https://shadowline-english.com.
	Origin string
	// Google is the Search Console property, or nil; IndexNow is nil when off.
	Google   *Google
	IndexNow *IndexNow
	// Inspect is how many addresses Google is asked about in one run.
	Inspect int
}

// KeyPath is where the IndexNow key is served, under the blog so the key
// covers every blog address.
const KeyPath = "/blog/indexnow.txt"

// SitemapPath is the blog's sitemap.
const SitemapPath = "/blog/sitemap.xml"

// FromConfig is the indexer the deployment is set up for.
func FromConfig(st *store.Store, cfg config.Config) *Indexer {
	ix := &Indexer{Store: st, Origin: cfg.SiteOrigin, Inspect: 20}
	if cfg.SearchConsoleKey != "" && cfg.SearchConsoleSite != "" {
		ix.Google = &Google{CredentialsFile: cfg.SearchConsoleKey, Site: cfg.SearchConsoleSite}
	}
	if cfg.IndexNow && cfg.IndexNowEndpoint != "" {
		ix.IndexNow = &IndexNow{Endpoint: cfg.IndexNowEndpoint}
	}
	return ix
}

// ErrBusy is a run asked for while another one is under way.
var ErrBusy = errors.New("search engines are being told already")

// Report is what one run did.
type Report struct {
	Pending   int `json:"pending"`
	Notified  int `json:"notified"`
	Inspected int `json:"inspected"`
}

// Run brings the list of blog addresses up to date, tells search engines about
// the ones that changed (all live ones again when all is set), and asks Google
// about a few. A channel that fails leaves its addresses pending for the next
// run, and its error is kept for the console.
func (ix *Indexer) Run(ctx context.Context, all bool, now time.Time) (Report, error) {
	var rep Report
	release, ok, err := ix.Store.IndexingLock(ctx)
	if err != nil {
		return rep, err
	}
	if !ok {
		return rep, ErrBusy
	}
	defer release()

	if err := ix.Store.SyncIndexedURLs(ctx, ix.Origin, blog.Path, now); err != nil {
		return rep, err
	}
	if all {
		if err := ix.Store.ResendAllURLs(ctx); err != nil {
			return rep, err
		}
	}
	pending, err := ix.Store.PendingURLs(ctx)
	if err != nil {
		return rep, err
	}
	rep.Pending = len(pending)
	if len(pending) > 0 {
		urls := make([]string, len(pending))
		for i, u := range pending {
			urls[i] = u.URL
		}
		// Told when every channel there is took them: one that failed tries
		// them all again next time.
		told := true
		if ix.IndexNow != nil {
			key, err := ix.Store.IndexNowKey(ctx)
			if err == nil {
				err = ix.IndexNow.Notify(ctx, key, ix.Origin+KeyPath, urls)
			}
			told = told && err == nil
			if err := ix.Store.RecordIndexingRun(ctx, "indexnow", err == nil, len(urls), errText(err), now); err != nil {
				return rep, err
			}
		}
		if ix.Google.Configured() {
			err := ix.Google.SubmitSitemap(ctx, ix.Origin+SitemapPath)
			told = told && err == nil
			if err := ix.Store.RecordIndexingRun(ctx, "sitemap", err == nil, len(urls), errText(err), now); err != nil {
				return rep, err
			}
		}
		if told && (ix.IndexNow != nil || ix.Google.Configured()) {
			if err := ix.Store.MarkNotified(ctx, urls, now); err != nil {
				return rep, err
			}
			rep.Notified = len(urls)
		}
	}

	if ix.Google.Configured() && ix.Inspect > 0 {
		next, err := ix.Store.URLsToInspect(ctx, now, ix.Inspect)
		if err != nil {
			return rep, err
		}
		n, err := ix.inspect(ctx, next, now)
		rep.Inspected = n
		if len(next) > 0 {
			if err := ix.Store.RecordIndexingRun(ctx, "inspect", err == nil, n, errText(err), now); err != nil {
				return rep, err
			}
		}
	}
	return rep, nil
}

// InspectOne asks Google about one address now.
func (ix *Indexer) InspectOne(ctx context.Context, page string, now time.Time) (store.IndexedURL, error) {
	if !ix.Google.Configured() {
		return store.IndexedURL{}, ErrNoGoogle
	}
	if _, err := ix.inspect(ctx, []store.IndexedURL{{URL: page}}, now); err != nil {
		return store.IndexedURL{}, err
	}
	state, err := ix.Store.IndexingStateOf(ctx, now)
	if err != nil {
		return store.IndexedURL{}, err
	}
	for _, u := range state.URLs {
		if u.URL == page {
			return u, nil
		}
	}
	return store.IndexedURL{}, store.ErrNotIndexed
}

// ErrNoGoogle is Google asked about with no Search Console property set up.
var ErrNoGoogle = errors.New("search console is not set up")

// inspect asks Google about each address, keeping each answer; it stops at
// the first refusal of the whole property (quota, rights), kept on that row.
func (ix *Indexer) inspect(ctx context.Context, urls []store.IndexedURL, now time.Time) (int, error) {
	n := 0
	for _, u := range urls {
		got, err := ix.Google.Inspect(ctx, u.URL)
		if err != nil {
			if serr := ix.Store.SaveInspection(ctx, u.URL, "", "", nil, err.Error(), now); serr != nil {
				return n, serr
			}
			return n, err
		}
		if err := ix.Store.SaveInspection(ctx, u.URL, got.Verdict, got.Coverage, got.LastCrawl, "", now); err != nil {
			return n, err
		}
		n++
	}
	return n, nil
}

func errText(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}

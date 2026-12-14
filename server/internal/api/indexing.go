package api

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/shadowline/server/internal/blog"
	"github.com/shadowline/server/internal/indexing"
	"github.com/shadowline/server/internal/store"
)

// Telling search engines about the blog, for the console's "Lập chỉ mục" page.

// indexer is the one set on the server, or the one the deployment is set up for.
func (s *Server) indexer() *indexing.Indexer {
	if s.Indexing != nil {
		return s.Indexing
	}
	return indexing.FromConfig(s.Store, s.Cfg)
}

// handleIndexNowKey serves the site's IndexNow key, which proves to the
// engines that the pings come from the site's owner.
func (s *Server) handleIndexNowKey(w http.ResponseWriter, r *http.Request) {
	key, err := s.Store.IndexNowKey(r.Context())
	if err != nil {
		s.failErr(w, err, "indexnow key")
		return
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	w.Header().Set("Cache-Control", "public, max-age=3600")
	_, _ = w.Write([]byte(key))
}

type indexingChannel struct {
	Name       string             `json:"name"`
	Configured bool               `json:"configured"`
	Last       *store.IndexingRun `json:"last"`
}

func (s *Server) handleIndexing(w http.ResponseWriter, r *http.Request) {
	ix := s.indexer()
	now := time.Now()
	// The list is brought up to date first, so a new article shows at once.
	if err := s.Store.SyncIndexedURLs(r.Context(), ix.Origin, blog.Path, now); err != nil {
		s.failErr(w, err, "sync blog urls")
		return
	}
	state, err := s.Store.IndexingStateOf(r.Context(), now)
	if err != nil {
		s.failErr(w, err, "indexing state")
		return
	}
	last := func(name string) *store.IndexingRun {
		for i := range state.Runs {
			if state.Runs[i].Channel == name {
				return &state.Runs[i]
			}
		}
		return nil
	}
	site := ""
	if ix.Google != nil {
		site = ix.Google.Site
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"origin":         ix.Origin,
		"keyLocation":    ix.Origin + indexing.KeyPath,
		"sitemap":        ix.Origin + indexing.SitemapPath,
		"site":           site,
		"inspectedToday": state.InspectedToday,
		"channels": []indexingChannel{
			{Name: "sitemap", Configured: ix.Google.Configured(), Last: last("sitemap")},
			{Name: "indexnow", Configured: ix.IndexNow != nil, Last: last("indexnow")},
			{Name: "inspect", Configured: ix.Google.Configured(), Last: last("inspect")},
		},
		"urls": state.URLs,
	})
}

func (s *Server) handleIndexingSubmit(w http.ResponseWriter, r *http.Request) {
	var body struct {
		All bool `json:"all"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
	defer cancel()
	rep, err := s.indexer().Run(ctx, body.All, time.Now())
	if errors.Is(err, indexing.ErrBusy) {
		failCode(w, http.StatusConflict, "indexing.busy", "search engines are being told already")
		return
	}
	if err != nil {
		s.failErr(w, err, "indexing run")
		return
	}
	writeJSON(w, http.StatusOK, rep)
}

func (s *Server) handleIndexingInspect(w http.ResponseWriter, r *http.Request) {
	var body struct {
		URL string `json:"url"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	u, err := s.indexer().InspectOne(ctx, strings.TrimSpace(body.URL), time.Now())
	switch {
	case errors.Is(err, indexing.ErrNoGoogle):
		failCode(w, http.StatusConflict, "indexing.noGoogle", "search console is not set up")
	case errors.Is(err, store.ErrNotIndexed):
		failCode(w, http.StatusNotFound, "indexing.unknown", "not a blog address")
	case err != nil:
		// Google's own refusal (rights, quota) is kept on the row and shown.
		failCode(w, http.StatusBadGateway, "indexing.google", err.Error())
	default:
		writeJSON(w, http.StatusOK, u)
	}
}

// handleTestIndexNow stands in for api.indexnow.org in the browser tests.
func (s *Server) handleTestIndexNow(w http.ResponseWriter, r *http.Request) {
	w.WriteHeader(http.StatusAccepted)
}

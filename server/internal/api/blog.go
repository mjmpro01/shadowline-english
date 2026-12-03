package api

import (
	"bytes"
	"errors"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/shadowline/server/internal/blog"
	"github.com/shadowline/server/internal/store"
)

// blogPageSize is how many articles one page of the blog lists.
const blogPageSize = 20

func (s *Server) blogSite() blog.Site {
	return blog.Site{Origin: s.Cfg.SiteOrigin, App: s.Cfg.AppOrigin}
}

// writePage sends a rendered blog page. Published pages may be cached for a
// few minutes by browsers and the proxy in front; anything else is not.
func writePage(w http.ResponseWriter, status int, contentType string, cache bool, body []byte) {
	h := w.Header()
	h.Set("Content-Type", contentType)
	if cache {
		h.Set("Cache-Control", "public, max-age=300")
	} else {
		h.Set("Cache-Control", "no-store")
	}
	w.WriteHeader(status)
	_, _ = w.Write(body)
}

const htmlType = "text/html; charset=utf-8"

// --- The public blog ---------------------------------------------------------

func (s *Server) blogIndex(lang string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		pageNo := 1
		if p := r.URL.Query().Get("page"); p != "" {
			n, err := strconv.Atoi(p)
			if err != nil || n < 1 || n > 10_000 {
				s.blogMessage(w, lang, false)
				return
			}
			pageNo = n
		}
		list, more, err := s.Store.PublishedArticles(r.Context(), lang, (pageNo-1)*blogPageSize, blogPageSize)
		if err != nil {
			s.failErr(w, err, "blog index")
			return
		}
		if pageNo > 1 && len(list) == 0 {
			s.blogMessage(w, lang, false)
			return
		}
		var out bytes.Buffer
		if err := blog.IndexPage(&out, s.blogSite(), lang, list, pageNo, more); err != nil {
			s.failErr(w, err, "render the blog index")
			return
		}
		writePage(w, http.StatusOK, htmlType, true, out.Bytes())
	}
}

func (s *Server) blogArticle(lang string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		a, err := s.Store.ArticleBySlug(r.Context(), lang, chi.URLParam(r, "slug"))
		if errors.Is(err, store.ErrNotFound) {
			s.blogMessage(w, lang, false)
			return
		}
		if err != nil {
			s.failErr(w, err, "blog article")
			return
		}
		if a.Status != "published" {
			s.blogMessage(w, lang, true)
			return
		}
		other, err := s.Store.ArticlePartner(r.Context(), a)
		if err != nil {
			s.failErr(w, err, "blog article partner")
			return
		}
		var out bytes.Buffer
		if err := blog.ArticlePage(&out, s.blogSite(), a, other, false); err != nil {
			s.failErr(w, err, "render an article")
			return
		}
		writePage(w, http.StatusOK, htmlType, true, out.Bytes())
	}
}

// blogMessage answers an address with no article: 410 for one taken down, so
// search engines drop it, and 404 otherwise.
func (s *Server) blogMessage(w http.ResponseWriter, lang string, gone bool) {
	var out bytes.Buffer
	if err := blog.MessagePage(&out, s.blogSite(), lang, gone); err != nil {
		fail(w, http.StatusNotFound, "not found")
		return
	}
	status := http.StatusNotFound
	if gone {
		status = http.StatusGone
	}
	writePage(w, status, htmlType, false, out.Bytes())
}

func (s *Server) handleBlogSitemap(w http.ResponseWriter, r *http.Request) {
	all, err := s.Store.AllPublishedArticles(r.Context())
	if err != nil {
		s.failErr(w, err, "blog sitemap")
		return
	}
	var out bytes.Buffer
	if err := blog.Sitemap(&out, s.blogSite(), all); err != nil {
		s.failErr(w, err, "render the sitemap")
		return
	}
	writePage(w, http.StatusOK, "application/xml; charset=utf-8", true, out.Bytes())
}

func (s *Server) blogFeed(lang string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		list, _, err := s.Store.PublishedArticles(r.Context(), lang, 0, blogPageSize)
		if err != nil {
			s.failErr(w, err, "blog feed")
			return
		}
		var out bytes.Buffer
		if err := blog.Feed(&out, s.blogSite(), lang, list); err != nil {
			s.failErr(w, err, "render the feed")
			return
		}
		writePage(w, http.StatusOK, "application/rss+xml; charset=utf-8", true, out.Bytes())
	}
}

// blogRoutes are the blog's public pages. The site proxies /blog/ here, so
// they sit at the root of the API, outside /api and its sign-in.
func (s *Server) blogRoutes(r chi.Router) {
	r.Get("/blog", func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/blog/", http.StatusMovedPermanently)
	})
	r.Get("/blog/", s.blogIndex("vi"))
	r.Get("/blog/sitemap.xml", s.handleBlogSitemap)
	r.Get("/blog/rss.xml", s.blogFeed("vi"))
	r.Get("/blog/en", func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/blog/en/", http.StatusMovedPermanently)
	})
	r.Get("/blog/en/", s.blogIndex("en"))
	r.Get("/blog/en/rss.xml", s.blogFeed("en"))
	r.Get("/blog/en/{slug}", s.blogArticle("en"))
	r.Get("/blog/{slug}", s.blogArticle("vi"))
}

// --- The console -------------------------------------------------------------

// adminArticle is an article as the console sees it, with where it is read.
type adminArticle struct {
	store.Article
	URL string `json:"url"`
}

func (s *Server) adminArticle(a store.Article) adminArticle {
	return adminArticle{Article: a, URL: s.Cfg.SiteOrigin + blog.Path(a.Lang, a.Slug)}
}

func (s *Server) failArticle(w http.ResponseWriter, err error, action string) {
	var bad store.ErrBadArticle
	if errors.As(err, &bad) {
		failCode(w, http.StatusBadRequest, "article.invalid", bad.Why)
		return
	}
	s.failErr(w, err, action)
}

func (s *Server) handleAllArticles(w http.ResponseWriter, r *http.Request) {
	list, err := s.Store.AllArticles(r.Context())
	if err != nil {
		s.failErr(w, err, "all articles")
		return
	}
	out := make([]adminArticle, 0, len(list))
	for _, a := range list {
		out = append(out, s.adminArticle(a))
	}
	writeJSON(w, http.StatusOK, out)
}

func (s *Server) handleCreateArticle(w http.ResponseWriter, r *http.Request) {
	var body store.ArticleInput
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	a, err := s.Store.CreateArticle(r.Context(), body, "manual")
	if err != nil {
		s.failArticle(w, err, "create an article")
		return
	}
	writeJSON(w, http.StatusCreated, s.adminArticle(a))
}

func (s *Server) handleUpdateArticle(w http.ResponseWriter, r *http.Request) {
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	var body store.ArticleInput
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	a, err := s.Store.UpdateArticle(r.Context(), id, body)
	if err != nil {
		s.failArticle(w, err, "update an article")
		return
	}
	writeJSON(w, http.StatusOK, s.adminArticle(a))
}

func (s *Server) handlePublishArticle(w http.ResponseWriter, r *http.Request) {
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	a, err := s.Store.PublishArticle(r.Context(), id, time.Now())
	if err != nil {
		s.failArticle(w, err, "publish an article")
		return
	}
	writeJSON(w, http.StatusOK, s.adminArticle(a))
}

func (s *Server) handleUnpublishArticle(w http.ResponseWriter, r *http.Request) {
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	a, err := s.Store.UnpublishArticle(r.Context(), id)
	if err != nil {
		s.failArticle(w, err, "unpublish an article")
		return
	}
	writeJSON(w, http.StatusOK, s.adminArticle(a))
}

func (s *Server) handleDeleteArticle(w http.ResponseWriter, r *http.Request) {
	id, ok := parseID(w, r)
	if !ok {
		return
	}
	if err := s.Store.DeleteArticle(r.Context(), id); err != nil {
		s.failErr(w, err, "delete an article")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

// handlePreviewArticle renders a body as the blog would, for the editor to
// show beside the Markdown before anything is saved.
func (s *Server) handlePreviewArticle(w http.ResponseWriter, r *http.Request) {
	var body struct {
		BodyMD string `json:"bodyMd"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	if len(body.BodyMD) > store.ArticleBodyMax {
		failCode(w, http.StatusBadRequest, "article.invalid", "the article is too long")
		return
	}
	site := s.blogSite()
	writeJSON(w, http.StatusOK, map[string]string{"html": string(blog.Markdown(body.BodyMD, site.Origin, site.App))})
}

package api_test

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

// The blog read inside the app: the published articles, the body rendered the
// way the site renders it, and the other language when there is one.

type blogCardJSON struct {
	ID          string  `json:"id"`
	Lang        string  `json:"lang"`
	Slug        string  `json:"slug"`
	Title       string  `json:"title"`
	Description string  `json:"description"`
	Topic       string  `json:"topic"`
	Cover       string  `json:"cover"`
	PublishedAt *string `json:"publishedAt"`
}

type blogListJSON struct {
	Posts []blogCardJSON `json:"posts"`
	More  bool           `json:"more"`
}

type blogPostJSON struct {
	blogCardJSON
	HTML  string `json:"html"`
	FAQ   []struct{ Q, A string }
	Other *struct {
		Lang string `json:"lang"`
		Slug string `json:"slug"`
	} `json:"other"`
	URL string `json:"url"`
}

func TestLearnersReadPublishedArticlesInTheApp(t *testing.T) {
	h := newHarness(t)
	admin := h.login("admin@example.com")
	learner := h.login("learner@example.com")

	// Signed out, there is nothing.
	expectStatus(t, h.anonymous().do("GET", "/api/blog", "", nil), http.StatusUnauthorized)

	vi := expect[articleJSON](t, admin.json("POST", "/api/admin/articles", anArticle(nil)), http.StatusCreated)
	if got := expect[blogListJSON](t, learner.do("GET", "/api/blog", "", nil), http.StatusOK); len(got.Posts) != 0 || got.More {
		t.Fatalf("a draft is listed: %+v", got)
	}
	expectStatus(t, learner.do("GET", "/api/blog/vi/phan-biet-since-va-for", "", nil), http.StatusNotFound)

	expect[articleJSON](t, admin.do("POST", "/api/admin/articles/"+vi.ID+"/publish", "", nil), http.StatusOK)
	list := expect[blogListJSON](t, learner.do("GET", "/api/blog?lang=vi", "", nil), http.StatusOK)
	if len(list.Posts) != 1 || list.Posts[0].Slug != "phan-biet-since-va-for" || list.Posts[0].Topic != "Ngữ pháp" || list.Posts[0].Cover != "grammar" ||
		list.Posts[0].PublishedAt == nil || list.More {
		t.Fatalf("the list: %+v", list)
	}
	if en := expect[blogListJSON](t, learner.do("GET", "/api/blog?lang=en", "", nil), http.StatusOK); len(en.Posts) != 0 {
		t.Fatalf("the English list has the Vietnamese article: %+v", en)
	}
	expectStatus(t, learner.do("GET", "/api/blog?lang=fr", "", nil), http.StatusBadRequest)
	expectStatus(t, learner.do("GET", "/api/blog?page=0", "", nil), http.StatusBadRequest)

	post := expect[blogPostJSON](t, learner.do("GET", "/api/blog/vi/phan-biet-since-va-for", "", nil), http.StatusOK)
	for _, want := range []string{
		`<h2 id="since-dung-voi-moc-thoi-gian">`,
		`<code>I have lived here since 2020.</code>`,
		`rel="nofollow noopener noreferrer"`,
	} {
		if !strings.Contains(post.HTML, want) {
			t.Errorf("the body is missing %s:\n%s", want, post.HTML)
		}
	}
	if strings.Contains(post.HTML, "<script") {
		t.Errorf("raw HTML went through: %s", post.HTML)
	}
	if post.URL != "https://site.example/blog/phan-biet-since-va-for" || post.Other != nil || len(post.FAQ) != 1 {
		t.Fatalf("the post: %+v", post)
	}

	// Its English version, once published, is linked both ways.
	en := expect[articleJSON](t, admin.json("POST", "/api/admin/articles", anArticle(map[string]any{
		"lang": "en", "pairId": vi.PairID, "title": "Since vs for: when to use which",
		"description": "Since takes a point in time, for takes a length of time. Here is how to choose.",
	})), http.StatusCreated)
	if got := expect[blogPostJSON](t, learner.do("GET", "/api/blog/vi/phan-biet-since-va-for", "", nil), http.StatusOK); got.Other != nil {
		t.Fatal("an English draft is linked")
	}
	expect[articleJSON](t, admin.do("POST", "/api/admin/articles/"+en.ID+"/publish", "", nil), http.StatusOK)
	got := expect[blogPostJSON](t, learner.do("GET", "/api/blog/vi/phan-biet-since-va-for", "", nil), http.StatusOK)
	if got.Other == nil || got.Other.Lang != "en" || got.Other.Slug != "since-vs-for-when-to-use-which" {
		t.Fatalf("the other language: %+v", got.Other)
	}
	back := expect[blogPostJSON](t, learner.do("GET", "/api/blog/en/since-vs-for-when-to-use-which", "", nil), http.StatusOK)
	if back.Other == nil || back.Other.Slug != "phan-biet-since-va-for" || back.URL != "https://site.example/blog/en/since-vs-for-when-to-use-which" {
		t.Fatalf("the English post: %+v", back)
	}

	// Taken down, it is gone; an unknown language is not a place.
	expect[articleJSON](t, admin.do("POST", "/api/admin/articles/"+vi.ID+"/unpublish", "", nil), http.StatusOK)
	expectStatus(t, learner.do("GET", "/api/blog/vi/phan-biet-since-va-for", "", nil), http.StatusGone)
	expectStatus(t, learner.do("GET", "/api/blog/fr/phan-biet-since-va-for", "", nil), http.StatusNotFound)
	if got := expect[blogListJSON](t, learner.do("GET", "/api/blog", "", nil), http.StatusOK); len(got.Posts) != 0 {
		t.Fatalf("a taken-down article is listed: %+v", got)
	}
}

// Twenty a page, newest first, and the next page says whether there is more.
func TestTheAppsBlogListIsPaged(t *testing.T) {
	h := newHarness(t)
	admin := h.login("admin@example.com")
	learner := h.login("learner@example.com")
	for i := 0; i < 21; i++ {
		a := expect[articleJSON](t, admin.json("POST", "/api/admin/articles", anArticle(map[string]any{
			"title": "Bài số " + strings.Repeat("a", i+1),
		})), http.StatusCreated)
		expect[articleJSON](t, admin.do("POST", "/api/admin/articles/"+a.ID+"/publish", "", nil), http.StatusOK)
	}
	first := expect[blogListJSON](t, learner.do("GET", "/api/blog", "", nil), http.StatusOK)
	if len(first.Posts) != 20 || !first.More {
		t.Fatalf("page 1: %d posts, more %v", len(first.Posts), first.More)
	}
	second := expect[blogListJSON](t, learner.do("GET", "/api/blog?page=2", "", nil), http.StatusOK)
	if len(second.Posts) != 1 || second.More || second.Posts[0].Title != "Bài số a" {
		t.Fatalf("page 2: %+v", second)
	}
}

type siteJSON struct {
	URL       string `json:"url"`
	Reachable bool   `json:"reachable"`
	Status    int    `json:"status"`
	Error     string `json:"error"`
}

// to sends every request to a test server, whatever its address.
type to struct{ base *url.URL }

func (t to) RoundTrip(r *http.Request) (*http.Response, error) {
	r = r.Clone(r.Context())
	r.URL.Scheme, r.URL.Host = t.base.Scheme, t.base.Host
	return http.DefaultTransport.RoundTrip(r)
}

// The console asks the public site for the blog's sitemap, and says whether
// the site's web server passes /blog on.
func TestTheConsoleSaysWhetherThePublicBlogIsReachable(t *testing.T) {
	h := newHarness(t)
	admin := h.login("admin@example.com")
	expectStatus(t, h.login("learner@example.com").do("GET", "/api/admin/articles/site", "", nil), http.StatusForbidden)

	answer := func(w http.ResponseWriter, r *http.Request) {}
	site := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { answer(w, r) }))
	t.Cleanup(site.Close)
	base, _ := url.Parse(site.URL)
	h.srv.SiteCheck = &http.Client{Transport: to{base}}

	var asked string
	answer = func(w http.ResponseWriter, r *http.Request) {
		asked = r.URL.Path
		_, _ = io.WriteString(w, `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>`)
	}
	got := expect[siteJSON](t, admin.do("GET", "/api/admin/articles/site", "", nil), http.StatusOK)
	if !got.Reachable || got.Status != 200 || got.URL != "https://site.example/blog/" || asked != "/blog/sitemap.xml" {
		t.Fatalf("served: %+v, asked %s", got, asked)
	}

	// No location /blog yet: the site's own 404 page.
	answer = func(w http.ResponseWriter, r *http.Request) { http.NotFound(w, r) }
	if got := expect[siteJSON](t, admin.do("GET", "/api/admin/articles/site", "", nil), http.StatusOK); got.Reachable || got.Status != 404 {
		t.Fatalf("not served: %+v", got)
	}
	// The landing page answering every path is not the blog either.
	answer = func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, "<!doctype html><title>Shadowline</title>")
	}
	if got := expect[siteJSON](t, admin.do("GET", "/api/admin/articles/site", "", nil), http.StatusOK); got.Reachable {
		t.Fatalf("the landing page counted: %+v", got)
	}
	// A redirect is not followed.
	answer = func(w http.ResponseWriter, r *http.Request) { http.Redirect(w, r, "/", http.StatusFound) }
	if got := expect[siteJSON](t, admin.do("GET", "/api/admin/articles/site", "", nil), http.StatusOK); got.Reachable || got.Status != 302 {
		t.Fatalf("redirected: %+v", got)
	}
	// The site down.
	site.Close()
	if got := expect[siteJSON](t, admin.do("GET", "/api/admin/articles/site", "", nil), http.StatusOK); got.Reachable || got.Error == "" {
		t.Fatalf("down: %+v", got)
	}
}

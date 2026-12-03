package api_test

import (
	"encoding/json"
	"io"
	"net/http"
	"regexp"
	"strings"
	"testing"
)

// The blog: articles about learning English, written in the console and read
// on the public site as plain pages search engines can index.

type articleJSON struct {
	ID          string  `json:"id"`
	PairID      string  `json:"pairId"`
	Lang        string  `json:"lang"`
	Slug        string  `json:"slug"`
	Title       string  `json:"title"`
	Status      string  `json:"status"`
	PublishedAt *string `json:"publishedAt"`
	URL         string  `json:"url"`
}

func anArticle(fields map[string]any) map[string]any {
	out := map[string]any{
		"lang":        "vi",
		"title":       "Phân biệt since và for",
		"description": "Khi nào dùng since, khi nào dùng for với thì hiện tại hoàn thành — kèm ví dụ dễ nhớ.",
		"bodyMd": "## Since dùng với mốc thời gian\n\nVí dụ: `I have lived here since 2020.`\n\n" +
			"# A heading one\n\n<script>alert(1)</script>\n\n[Cambridge](https://dictionary.cambridge.org) · [luyện ngay](/blog/)",
		"faq":     []map[string]string{{"q": "Since có dùng với thì quá khứ đơn không?", "a": "Không, since đi với hiện tại hoàn thành."}},
		"keyword": "since và for",
		"topic":   "Ngữ pháp",
	}
	for k, v := range fields {
		out[k] = v
	}
	return out
}

func page(t *testing.T, c *client, path string, want int) string {
	t.Helper()
	resp := c.do("GET", path, "", nil)
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != want {
		t.Fatalf("GET %s: got %d, want %d: %s", path, resp.StatusCode, want, body)
	}
	return string(body)
}

// A draft is not on the site; published, it is a full page with what search
// engines read, and the list and sitemap carry it.
func TestAPublishedArticleIsAPageSearchEnginesCanRead(t *testing.T) {
	h := newHarness(t)
	admin := h.login("admin@example.com")
	reader := h.anonymous()

	a := expect[articleJSON](t, admin.json("POST", "/api/admin/articles", anArticle(nil)), http.StatusCreated)
	if a.Slug != "phan-biet-since-va-for" || a.Status != "draft" || a.URL != "https://site.example/blog/phan-biet-since-va-for" {
		t.Fatalf("created: %+v", a)
	}
	page(t, reader, "/blog/phan-biet-since-va-for", http.StatusNotFound)
	if strings.Contains(page(t, reader, "/blog/", http.StatusOK), "since") {
		t.Fatal("a draft is listed")
	}

	a = expect[articleJSON](t, admin.do("POST", "/api/admin/articles/"+a.ID+"/publish", "", nil), http.StatusOK)
	if a.Status != "published" || a.PublishedAt == nil {
		t.Fatalf("published: %+v", a)
	}
	html := page(t, reader, "/blog/phan-biet-since-va-for", http.StatusOK)
	for _, want := range []string{
		`<html lang="vi">`,
		`<title>Phân biệt since và for | Shadowline English</title>`,
		`<meta name="description" content="Khi nào dùng since`,
		`<link rel="canonical" href="https://site.example/blog/phan-biet-since-va-for">`,
		`"@type":"Article"`, `"@type":"BreadcrumbList"`, `"@type":"FAQPage"`,
		`<h2 id="since-dung-voi-moc-thoi-gian">`, `<code>I have lived here since 2020.</code>`,
		`<h2 id="a-heading-one">A heading one</h2>`,
		`href="https://dictionary.cambridge.org" rel="nofollow noopener noreferrer" target="_blank"`,
		`<a href="/blog/">luyện ngay</a>`,
		`Since có dùng với thì quá khứ đơn không?`,
		`href="http://localhost:5173"`,
	} {
		if !strings.Contains(html, want) {
			t.Errorf("the page is missing %s", want)
		}
	}
	if strings.Contains(html, "<script>alert") || strings.Contains(html, "noindex") {
		t.Errorf("raw HTML went through, or the page is kept out of search:\n%s", html)
	}
	// Every JSON-LD block is valid JSON.
	for _, m := range regexp.MustCompile(`(?s)<script type="application/ld\+json">(.*?)</script>`).FindAllStringSubmatch(html, -1) {
		var v map[string]any
		if err := json.Unmarshal([]byte(m[1]), &v); err != nil {
			t.Errorf("JSON-LD does not parse: %v\n%s", err, m[1])
		}
	}

	if !strings.Contains(page(t, reader, "/blog/", http.StatusOK), `href="/blog/phan-biet-since-va-for"`) {
		t.Error("the blog does not list it")
	}
	sitemap := page(t, reader, "/blog/sitemap.xml", http.StatusOK)
	if !strings.Contains(sitemap, "<loc>https://site.example/blog/phan-biet-since-va-for</loc>") {
		t.Errorf("the sitemap: %s", sitemap)
	}
	if !strings.Contains(page(t, reader, "/blog/rss.xml", http.StatusOK), "<title>Phân biệt since và for</title>") {
		t.Error("the feed does not carry it")
	}
}

// The two languages of an article point at each other, and at nothing else.
func TestAnArticleAndItsEnglishVersionLinkToEachOther(t *testing.T) {
	h := newHarness(t)
	admin := h.login("admin@example.com")
	reader := h.anonymous()
	vi := expect[articleJSON](t, admin.json("POST", "/api/admin/articles", anArticle(nil)), http.StatusCreated)
	en := expect[articleJSON](t, admin.json("POST", "/api/admin/articles", anArticle(map[string]any{
		"lang": "en", "pairId": vi.PairID, "title": "Since vs for: when to use which",
		"description": "Since takes a point in time, for takes a length of time. Here is how to choose.",
	})), http.StatusCreated)
	if en.PairID != vi.PairID || en.Slug != "since-vs-for-when-to-use-which" {
		t.Fatalf("the English version: %+v", en)
	}
	// A second English version of the same article is refused.
	expectStatus(t, admin.json("POST", "/api/admin/articles", anArticle(map[string]any{
		"lang": "en", "pairId": vi.PairID, "title": "Another"})), http.StatusBadRequest)

	expect[articleJSON](t, admin.do("POST", "/api/admin/articles/"+vi.ID+"/publish", "", nil), http.StatusOK)
	if strings.Contains(page(t, reader, "/blog/phan-biet-since-va-for", http.StatusOK), "hreflang") {
		t.Error("an unpublished English version is linked")
	}
	expect[articleJSON](t, admin.do("POST", "/api/admin/articles/"+en.ID+"/publish", "", nil), http.StatusOK)
	html := page(t, reader, "/blog/phan-biet-since-va-for", http.StatusOK)
	for _, want := range []string{
		`<link rel="alternate" hreflang="en" href="https://site.example/blog/en/since-vs-for-when-to-use-which">`,
		`<link rel="alternate" hreflang="x-default" href="https://site.example/blog/phan-biet-since-va-for">`,
		`Read in English`,
	} {
		if !strings.Contains(html, want) {
			t.Errorf("the Vietnamese page is missing %s", want)
		}
	}
	english := page(t, reader, "/blog/en/since-vs-for-when-to-use-which", http.StatusOK)
	if !strings.Contains(english, `<html lang="en">`) || !strings.Contains(english, `Đọc bằng tiếng Việt`) {
		t.Error("the English page")
	}
	if !strings.Contains(page(t, reader, "/blog/sitemap.xml", http.StatusOK), `hreflang="en"`) {
		t.Error("the sitemap does not pair them")
	}
	// The same slug can be used in each language, but not twice in one.
	expectStatus(t, admin.json("POST", "/api/admin/articles", anArticle(nil)), http.StatusBadRequest)
}

// Taken down, an article's address says it is gone, so search engines drop
// it; published again, it keeps its first date.
func TestAnArticleTakenDownIsGone(t *testing.T) {
	h := newHarness(t)
	admin := h.login("admin@example.com")
	reader := h.anonymous()
	a := expect[articleJSON](t, admin.json("POST", "/api/admin/articles", anArticle(nil)), http.StatusCreated)
	first := expect[articleJSON](t, admin.do("POST", "/api/admin/articles/"+a.ID+"/publish", "", nil), http.StatusOK)

	down := expect[articleJSON](t, admin.do("POST", "/api/admin/articles/"+a.ID+"/unpublish", "", nil), http.StatusOK)
	if down.Status != "unpublished" {
		t.Fatalf("taken down: %+v", down)
	}
	if html := page(t, reader, "/blog/phan-biet-since-va-for", http.StatusGone); !strings.Contains(html, `noindex`) {
		t.Error("the gone page can be indexed")
	}
	if strings.Contains(page(t, reader, "/blog/sitemap.xml", http.StatusOK), "phan-biet") {
		t.Error("the sitemap still lists it")
	}
	again := expect[articleJSON](t, admin.do("POST", "/api/admin/articles/"+a.ID+"/publish", "", nil), http.StatusOK)
	if *again.PublishedAt != *first.PublishedAt {
		t.Errorf("its date moved: %s → %s", *first.PublishedAt, *again.PublishedAt)
	}
	expectStatus(t, admin.do("DELETE", "/api/admin/articles/"+a.ID, "", nil), http.StatusNoContent)
	page(t, reader, "/blog/phan-biet-since-va-for", http.StatusNotFound)
}

// What the console refuses, and who may use it.
func TestTheConsoleKeepsArticlesWellFormed(t *testing.T) {
	h := newHarness(t)
	admin := h.login("admin@example.com")
	learner := h.login("learner@example.com")

	expectStatus(t, learner.do("GET", "/api/admin/articles", "", nil), http.StatusForbidden)
	expectStatus(t, learner.json("POST", "/api/admin/articles", anArticle(nil)), http.StatusForbidden)

	for name, bad := range map[string]map[string]any{
		"no title":      {"title": " "},
		"a language":    {"lang": "fr"},
		"a bad slug":    {"slug": "Since For!"},
		"a reserved":    {"slug": "en"},
		"half an FAQ":   {"faq": []map[string]string{{"q": "A question?", "a": ""}}},
		"a long title":  {"title": strings.Repeat("a", 121)},
		"a pair absent": {"lang": "en", "pairId": "00000000-0000-0000-0000-000000000001"},
	} {
		expectStatus(t, admin.json("POST", "/api/admin/articles", anArticle(bad)), http.StatusBadRequest)
		_ = name
	}

	// A draft can be bare; publishing asks for a description and a body.
	bare := expect[articleJSON](t, admin.json("POST", "/api/admin/articles", anArticle(map[string]any{
		"description": "", "bodyMd": "", "slug": "bare"})), http.StatusCreated)
	expectStatus(t, admin.do("POST", "/api/admin/articles/"+bare.ID+"/publish", "", nil), http.StatusBadRequest)

	// The editor's preview renders Markdown as the site will.
	got := expect[map[string]string](t, admin.json("POST", "/api/admin/articles/preview",
		map[string]string{"bodyMd": "**bold** <b>raw</b>"}), http.StatusOK)
	if !strings.Contains(got["html"], "<strong>bold</strong>") || strings.Contains(got["html"], "<b>raw</b>") {
		t.Errorf("preview: %s", got["html"])
	}

	all := expect[[]articleJSON](t, admin.do("GET", "/api/admin/articles", "", nil), http.StatusOK)
	if len(all) != 1 {
		t.Fatalf("the console lists %d", len(all))
	}
	// An empty blog says so, and a page past the end is not found.
	reader := h.anonymous()
	if !strings.Contains(page(t, reader, "/blog/en/", http.StatusOK), "No articles yet") {
		t.Error("the empty blog")
	}
	page(t, reader, "/blog/?page=2", http.StatusNotFound)
	page(t, reader, "/blog/?page=x", http.StatusNotFound)
}

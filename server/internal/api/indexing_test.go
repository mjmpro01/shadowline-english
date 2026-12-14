package api_test

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/shadowline/server/internal/indexing"
)

// Search engines: IndexNow, Search Console's sitemap and its inspections,
// played by one fake server that keeps what it was sent.
type fakeEngines struct {
	srv       *httptest.Server
	mu        sync.Mutex
	pings     []map[string]any
	sitemaps  []string
	inspected []string
	failPings bool
}

func newFakeEngines(t *testing.T) *fakeEngines {
	f := &fakeEngines{}
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.mu.Lock()
		defer f.mu.Unlock()
		switch {
		case r.URL.Path == "/indexnow":
			if f.failPings {
				w.WriteHeader(http.StatusInternalServerError)
				return
			}
			var body map[string]any
			_ = json.NewDecoder(r.Body).Decode(&body)
			f.pings = append(f.pings, body)
			w.WriteHeader(http.StatusAccepted)
		case r.URL.Path == "/token":
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"access_token":"gsc","token_type":"Bearer","expires_in":3600}`))
		case r.Method == http.MethodPut && strings.Contains(r.URL.EscapedPath(), "/sitemaps/"):
			if r.Header.Get("Authorization") != "Bearer gsc" {
				t.Errorf("sitemap without the account: %v", r.Header)
			}
			f.sitemaps = append(f.sitemaps, r.URL.EscapedPath())
			w.WriteHeader(http.StatusNoContent)
		case r.URL.Path == "/v1/urlInspection/index:inspect":
			var body struct {
				URL  string `json:"inspectionUrl"`
				Site string `json:"siteUrl"`
			}
			_ = json.NewDecoder(r.Body).Decode(&body)
			f.inspected = append(f.inspected, body.URL)
			verdict, coverage := "PASS", "Submitted and indexed"
			if strings.HasSuffix(body.URL, "/blog/") {
				verdict, coverage = "NEUTRAL", "Discovered - currently not indexed"
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"inspectionResult": map[string]any{
				"indexStatusResult": map[string]any{"verdict": verdict, "coverageState": coverage, "lastCrawlTime": "2026-12-01T08:00:00Z"},
			}})
		default:
			t.Errorf("asked %s %s", r.Method, r.URL.Path)
		}
	}))
	t.Cleanup(f.srv.Close)
	return f
}

// pinged is every address IndexNow has been sent, in order.
func (f *fakeEngines) pinged() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	var out []string
	for _, p := range f.pings {
		for _, u := range p["urlList"].([]any) {
			out = append(out, u.(string))
		}
	}
	return out
}

func serviceAccount(t *testing.T, tokenURL string) string {
	key, _ := rsa.GenerateKey(rand.Reader, 2048)
	pemKey := pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: x509.MarshalPKCS1PrivateKey(key)})
	file := filepath.Join(t.TempDir(), "gsc.json")
	creds, _ := json.Marshal(map[string]string{
		"type": "service_account", "client_email": "owner@project.iam.gserviceaccount.com",
		"private_key": string(pemKey), "private_key_id": "1", "token_uri": tokenURL,
	})
	if err := os.WriteFile(file, creds, 0o600); err != nil {
		t.Fatal(err)
	}
	return file
}

func (h *harness) withEngines(t *testing.T) *fakeEngines {
	f := newFakeEngines(t)
	h.srv.Indexing = &indexing.Indexer{
		Store: h.store, Origin: "https://site.example", Inspect: 20,
		Google:   &indexing.Google{CredentialsFile: serviceAccount(t, f.srv.URL+"/token"), Site: "sc-domain:site.example", Base: f.srv.URL},
		IndexNow: &indexing.IndexNow{Endpoint: f.srv.URL + "/indexnow"},
	}
	return f
}

type indexedJSON struct {
	URL           string  `json:"url"`
	Live          bool    `json:"live"`
	NotifiedAt    *string `json:"notifiedAt"`
	GoogleVerdict string  `json:"googleVerdict"`
	LastCrawl     *string `json:"lastCrawl"`
}

type indexingJSON struct {
	KeyLocation string `json:"keyLocation"`
	Channels    []struct {
		Name       string `json:"name"`
		Configured bool   `json:"configured"`
		Last       *struct {
			OK    bool   `json:"ok"`
			Error string `json:"error"`
		} `json:"last"`
	} `json:"channels"`
	URLs []indexedJSON `json:"urls"`
}

type indexingReport struct {
	Pending, Notified, Inspected int
}

func submit(t *testing.T, c *client, all bool) indexingReport {
	t.Helper()
	return expect[indexingReport](t, c.json("POST", "/api/admin/indexing/submit", map[string]any{"all": all}), http.StatusOK)
}

// A published article is announced once; an edit, a take-down and a resend
// announce it again; Google is asked how it is indexed.
func TestSearchEnginesHearOfEachChangeToTheBlog(t *testing.T) {
	h := newHarness(t)
	f := h.withEngines(t)
	admin := h.login("admin@example.com")
	const article = "https://site.example/blog/phan-biet-since-va-for"

	a := expect[articleJSON](t, admin.json("POST", "/api/admin/articles", anArticle(nil)), http.StatusCreated)
	if got := submit(t, admin, false); got.Notified != 0 {
		t.Fatalf("a draft was announced: %+v", got)
	}
	expect[articleJSON](t, admin.do("POST", "/api/admin/articles/"+a.ID+"/publish", "", nil), http.StatusOK)

	state := expect[indexingJSON](t, admin.do("GET", "/api/admin/indexing", "", nil), http.StatusOK)
	if len(state.URLs) != 2 || state.KeyLocation != "https://site.example/blog/indexnow.txt" {
		t.Fatalf("the list: %+v", state)
	}
	for _, u := range state.URLs {
		if u.NotifiedAt != nil || !u.Live {
			t.Fatalf("not pending: %+v", u)
		}
	}

	got := submit(t, admin, false)
	if got.Notified != 2 || got.Inspected != 2 {
		t.Fatalf("the first run: %+v", got)
	}
	if p := f.pinged(); !slices.Contains(p, article) || !slices.Contains(p, "https://site.example/blog/") {
		t.Fatalf("pinged %v", p)
	}
	ping := f.pings[0]
	if ping["host"] != "site.example" || ping["keyLocation"] != "https://site.example/blog/indexnow.txt" {
		t.Fatalf("the ping: %v", ping)
	}
	// The key the ping carries is the one the site serves.
	key := page(t, h.anonymous(), "/blog/indexnow.txt", http.StatusOK)
	if key == "" || ping["key"] != key {
		t.Fatalf("key %q, pinged with %v", key, ping["key"])
	}
	if len(f.sitemaps) != 1 || !strings.Contains(f.sitemaps[0], "sc-domain%3Asite.example/sitemaps/https%3A%2F%2Fsite.example%2Fblog%2Fsitemap.xml") {
		t.Fatalf("sitemaps %v", f.sitemaps)
	}
	state = expect[indexingJSON](t, admin.do("GET", "/api/admin/indexing", "", nil), http.StatusOK)
	for _, u := range state.URLs {
		want := "PASS"
		if strings.HasSuffix(u.URL, "/blog/") {
			want = "NEUTRAL"
		}
		if u.NotifiedAt == nil || u.GoogleVerdict != want || u.LastCrawl == nil {
			t.Fatalf("after the run: %+v", u)
		}
	}
	for _, c := range state.Channels {
		if !c.Configured || c.Last == nil || !c.Last.OK {
			t.Fatalf("channel %+v", c)
		}
	}

	// Nothing changed: nothing sent, and Google is not asked again so soon.
	if got := submit(t, admin, false); got.Notified != 0 || got.Inspected != 0 || len(f.pings) != 1 {
		t.Fatalf("a second run: %+v, %d pings", got, len(f.pings))
	}

	// Edited: announced again.
	time.Sleep(10 * time.Millisecond)
	expect[articleJSON](t, admin.json("PUT", "/api/admin/articles/"+a.ID, anArticle(map[string]any{"description": "Since đi với mốc thời gian, for đi với khoảng thời gian — ví dụ và bài tập nhỏ."})), http.StatusOK)
	if got := submit(t, admin, false); got.Notified == 0 || !slices.Contains(f.pinged()[2:], article) {
		t.Fatalf("an edit: %+v %v", got, f.pinged())
	}

	// Taken down: announced as gone, and no longer asked about.
	expect[articleJSON](t, admin.do("POST", "/api/admin/articles/"+a.ID+"/unpublish", "", nil), http.StatusOK)
	before := len(f.pinged())
	submit(t, admin, false)
	if !slices.Contains(f.pinged()[before:], article) {
		t.Fatalf("a take-down was not announced: %v", f.pinged())
	}
	state = expect[indexingJSON](t, admin.do("GET", "/api/admin/indexing", "", nil), http.StatusOK)
	for _, u := range state.URLs {
		if u.URL == article && u.Live {
			t.Fatalf("still live: %+v", u)
		}
	}

	// Published again, then everything resent on demand.
	expect[articleJSON](t, admin.do("POST", "/api/admin/articles/"+a.ID+"/publish", "", nil), http.StatusOK)
	submit(t, admin, false)
	before = len(f.pinged())
	if got := submit(t, admin, true); got.Notified != 2 || len(f.pinged())-before != 2 {
		t.Fatalf("resent: %+v", got)
	}
}

// A channel that fails keeps its addresses waiting; the console says why.
func TestAFailedAnnouncementIsTriedAgain(t *testing.T) {
	h := newHarness(t)
	f := h.withEngines(t)
	admin := h.login("admin@example.com")
	a := expect[articleJSON](t, admin.json("POST", "/api/admin/articles", anArticle(nil)), http.StatusCreated)
	expect[articleJSON](t, admin.do("POST", "/api/admin/articles/"+a.ID+"/publish", "", nil), http.StatusOK)

	f.mu.Lock()
	f.failPings = true
	f.mu.Unlock()
	if got := submit(t, admin, false); got.Notified != 0 || got.Pending != 2 {
		t.Fatalf("a failed run: %+v", got)
	}
	state := expect[indexingJSON](t, admin.do("GET", "/api/admin/indexing", "", nil), http.StatusOK)
	for _, c := range state.Channels {
		if c.Name == "indexnow" && (c.Last == nil || c.Last.OK || !strings.Contains(c.Last.Error, "500")) {
			t.Fatalf("the failure is not shown: %+v", c)
		}
	}

	f.mu.Lock()
	f.failPings = false
	f.mu.Unlock()
	if got := submit(t, admin, false); got.Notified != 2 {
		t.Fatalf("the retry: %+v", got)
	}
}

// One run at a time; one address asked about on demand; the console only.
func TestIndexingIsTheConsolesAlone(t *testing.T) {
	h := newHarness(t)
	h.withEngines(t)
	admin := h.login("admin@example.com")
	learner := h.login("learner@example.com")
	a := expect[articleJSON](t, admin.json("POST", "/api/admin/articles", anArticle(nil)), http.StatusCreated)
	expect[articleJSON](t, admin.do("POST", "/api/admin/articles/"+a.ID+"/publish", "", nil), http.StatusOK)

	expectStatus(t, learner.do("GET", "/api/admin/indexing", "", nil), http.StatusForbidden)
	expectStatus(t, learner.json("POST", "/api/admin/indexing/submit", map[string]any{}), http.StatusForbidden)

	release, ok, err := h.store.IndexingLock(context.Background())
	if err != nil || !ok {
		t.Fatal(ok, err)
	}
	expectCode(t, admin.json("POST", "/api/admin/indexing/submit", map[string]any{}), http.StatusConflict, "indexing.busy")
	release()

	expect[indexingJSON](t, admin.do("GET", "/api/admin/indexing", "", nil), http.StatusOK)
	u := expect[indexedJSON](t, admin.json("POST", "/api/admin/indexing/inspect",
		map[string]any{"url": "https://site.example/blog/phan-biet-since-va-for"}), http.StatusOK)
	if u.GoogleVerdict != "PASS" {
		t.Fatalf("inspected: %+v", u)
	}
	expectCode(t, admin.json("POST", "/api/admin/indexing/inspect", map[string]any{"url": "https://elsewhere.example/"}),
		http.StatusNotFound, "indexing.unknown")

	// An article's own address is still an article beside the key's file.
	if !strings.Contains(page(t, h.anonymous(), "/blog/phan-biet-since-va-for", http.StatusOK), "since") {
		t.Fatal("the article")
	}
	resp := h.anonymous().do("GET", "/blog/indexnow.txt", "", nil)
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if !strings.HasPrefix(resp.Header.Get("Content-Type"), "text/plain") || len(body) != 32 {
		t.Fatalf("the key: %s %q", resp.Header.Get("Content-Type"), body)
	}
}

// A new title is a new address: the old one is announced as gone.
func TestARenamedArticleLeavesItsOldAddressGone(t *testing.T) {
	h := newHarness(t)
	f := h.withEngines(t)
	admin := h.login("admin@example.com")
	a := expect[articleJSON](t, admin.json("POST", "/api/admin/articles", anArticle(nil)), http.StatusCreated)
	expect[articleJSON](t, admin.do("POST", "/api/admin/articles/"+a.ID+"/publish", "", nil), http.StatusOK)
	submit(t, admin, false)

	renamed := expect[articleJSON](t, admin.json("PUT", "/api/admin/articles/"+a.ID,
		anArticle(map[string]any{"title": "Since và for: khác nhau thế nào"})), http.StatusOK)
	if renamed.Slug == a.Slug {
		t.Skip("the slug did not follow the title")
	}
	before := len(f.pinged())
	submit(t, admin, false)
	sent := f.pinged()[before:]
	if !slices.Contains(sent, "https://site.example/blog/"+a.Slug) || !slices.Contains(sent, "https://site.example/blog/"+renamed.Slug) {
		t.Fatalf("sent %v", sent)
	}
	state := expect[indexingJSON](t, admin.do("GET", "/api/admin/indexing", "", nil), http.StatusOK)
	for _, u := range state.URLs {
		if u.URL == "https://site.example/blog/"+a.Slug && u.Live {
			t.Fatalf("the old address is still live: %+v", u)
		}
	}
}

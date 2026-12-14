// Package indexing tells search engines about the blog: every article
// published, edited or taken down. Google gets the blog's sitemap submitted
// to the site's Search Console property, and is asked how each address is
// indexed; Bing, Yandex and the other IndexNow engines get each address that
// changed. See docs/blog.md.
package indexing

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"golang.org/x/oauth2"
	"golang.org/x/oauth2/google"
)

// The Search Console scopes: submitting a sitemap needs the property's owner;
// inspecting an address needs only to read.
const (
	scopeWrite = "https://www.googleapis.com/auth/webmasters"
	scopeRead  = "https://www.googleapis.com/auth/webmasters.readonly"
)

// Google is the site's Search Console property, signed in as a service account.
type Google struct {
	// CredentialsFile is the service account's JSON key; Site the property,
	// "sc-domain:shadowline-english.com" or "https://shadowline-english.com/".
	CredentialsFile string
	Site            string
	// Base replaces https://searchconsole.googleapis.com, TokenURL the key's
	// own token address, and Client the HTTP client: for tests.
	Base     string
	TokenURL string
	Client   *http.Client
}

// Configured is whether there is a property to talk to.
func (g *Google) Configured() bool { return g != nil && g.CredentialsFile != "" && g.Site != "" }

func (g *Google) client(ctx context.Context, scope string) (*http.Client, error) {
	key, err := os.ReadFile(g.CredentialsFile)
	if err != nil {
		return nil, fmt.Errorf("search console key: %w", err)
	}
	conf, err := google.JWTConfigFromJSON(key, scope)
	if err != nil {
		return nil, fmt.Errorf("search console key: %w", err)
	}
	if g.TokenURL != "" {
		conf.TokenURL = g.TokenURL
	}
	if g.Client != nil {
		ctx = context.WithValue(ctx, oauth2.HTTPClient, g.Client)
	}
	return conf.Client(ctx), nil
}

func (g *Google) base() string {
	if g.Base != "" {
		return strings.TrimRight(g.Base, "/")
	}
	return "https://searchconsole.googleapis.com"
}

// segment escapes a value for one path segment, slashes and colons included.
func segment(s string) string {
	return strings.ReplaceAll(url.QueryEscape(s), "+", "%20")
}

// SubmitSitemap submits (or submits again) a sitemap to the property, which
// has Google read it soon.
func (g *Google) SubmitSitemap(ctx context.Context, feed string) error {
	c, err := g.client(ctx, scopeWrite)
	if err != nil {
		return err
	}
	u := g.base() + "/webmasters/v3/sites/" + segment(g.Site) + "/sitemaps/" + segment(feed)
	req, err := http.NewRequestWithContext(ctx, http.MethodPut, u, nil)
	if err != nil {
		return err
	}
	return send(c, req, nil)
}

// Inspection is what Google says about one address.
type Inspection struct {
	// Verdict is PASS (indexed), NEUTRAL (not indexed, nothing wrong) or FAIL.
	Verdict   string
	Coverage  string
	LastCrawl *time.Time
}

// Inspect asks Google how it has indexed one address of the property.
func (g *Google) Inspect(ctx context.Context, page string) (Inspection, error) {
	var out Inspection
	c, err := g.client(ctx, scopeRead)
	if err != nil {
		return out, err
	}
	body, _ := json.Marshal(map[string]string{"inspectionUrl": page, "siteUrl": g.Site, "languageCode": "vi"})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, g.base()+"/v1/urlInspection/index:inspect", bytes.NewReader(body))
	if err != nil {
		return out, err
	}
	req.Header.Set("Content-Type", "application/json")
	var got struct {
		InspectionResult struct {
			IndexStatusResult struct {
				Verdict       string `json:"verdict"`
				CoverageState string `json:"coverageState"`
				LastCrawlTime string `json:"lastCrawlTime"`
			} `json:"indexStatusResult"`
		} `json:"inspectionResult"`
	}
	if err := send(c, req, &got); err != nil {
		return out, err
	}
	r := got.InspectionResult.IndexStatusResult
	out.Verdict, out.Coverage = r.Verdict, r.CoverageState
	if t, err := time.Parse(time.RFC3339, r.LastCrawlTime); err == nil {
		out.LastCrawl = &t
	}
	return out, nil
}

// send does a request and reads a JSON answer into into, if given; an answer
// that is not 2xx is an error carrying Google's own message.
func send(c *http.Client, req *http.Request, into any) error {
	res, err := c.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
	if res.StatusCode/100 != 2 {
		var e struct {
			Error struct {
				Message string `json:"message"`
			} `json:"error"`
		}
		if json.Unmarshal(raw, &e) == nil && e.Error.Message != "" {
			return fmt.Errorf("%d: %s", res.StatusCode, e.Error.Message)
		}
		return fmt.Errorf("%d %s", res.StatusCode, strings.TrimSpace(string(raw)))
	}
	if into == nil || len(raw) == 0 {
		return nil
	}
	return json.Unmarshal(raw, into)
}

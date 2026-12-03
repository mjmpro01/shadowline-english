package questions

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"golang.org/x/oauth2"
	"golang.org/x/oauth2/google"
)

// SearchConsoleSource reads what people searched on Google before they saw
// the site, from its own Search Console property, signed in as a service
// account that has read access to it.
type SearchConsoleSource struct {
	// CredentialsFile is the service account's JSON key.
	CredentialsFile string
	// Site is the property: "sc-domain:shadowline-english.com" or
	// "https://shadowline-english.com/".
	Site   string
	Base   string // https://searchconsole.googleapis.com, for tests to replace
	Client *http.Client
	// TokenURL replaces the key file's own token address, for tests.
	TokenURL string
}

func (s *SearchConsoleSource) Name() string { return SearchConsole }
func (s *SearchConsoleSource) Configured() bool {
	return s.CredentialsFile != "" && s.Site != ""
}

const webmastersReadonly = "https://www.googleapis.com/auth/webmasters.readonly"

func (s *SearchConsoleSource) Fetch(ctx context.Context, since time.Time) ([]Item, error) {
	key, err := os.ReadFile(s.CredentialsFile)
	if err != nil {
		return nil, fmt.Errorf("search console key: %w", err)
	}
	conf, err := google.JWTConfigFromJSON(key, webmastersReadonly)
	if err != nil {
		return nil, fmt.Errorf("search console key: %w", err)
	}
	if s.TokenURL != "" {
		conf.TokenURL = s.TokenURL
	}
	if s.Client != nil {
		ctx = context.WithValue(ctx, oauth2.HTTPClient, s.Client)
	}
	c := conf.Client(ctx)
	base := s.Base
	if base == "" {
		base = "https://searchconsole.googleapis.com"
	}
	// Search Console's data lags by two or three days.
	end := time.Now().UTC().AddDate(0, 0, -2)
	start := end.AddDate(0, 0, -28)
	if since.After(start) && since.Before(end) {
		start = since
	}
	body, _ := json.Marshal(map[string]any{
		"startDate": start.Format("2006-01-02"), "endDate": end.Format("2006-01-02"),
		"dimensions": []string{"query"}, "rowLimit": 1000,
	})
	// The property is one path segment, its colon and slashes escaped.
	u := base + "/webmasters/v3/sites/" + strings.ReplaceAll(url.QueryEscape(s.Site), "+", "%20") + "/searchAnalytics/query"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, u, bytes.NewReader(body))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	var got struct {
		Rows []struct {
			Keys        []string `json:"keys"`
			Clicks      float64  `json:"clicks"`
			Impressions float64  `json:"impressions"`
			Position    float64  `json:"position"`
		} `json:"rows"`
	}
	if err := doJSON(c, req, &got); err != nil {
		return nil, fmt.Errorf("search console: %w", err)
	}
	out := make([]Item, 0, len(got.Rows))
	for _, r := range got.Rows {
		if len(r.Keys) == 0 {
			continue
		}
		q := strings.TrimSpace(r.Keys[0])
		lang := LangOf(q)
		out = append(out, Item{
			Source: SearchConsole, ExternalID: fold(q), Text: q, Lang: lang,
			Impressions: int(r.Impressions), Clicks: int(r.Clicks), Position: r.Position,
		})
	}
	return out, nil
}

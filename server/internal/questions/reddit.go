package questions

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

// RedditSource reads the week's top posts of a few learner subreddits through
// Reddit's API, signed in as the app alone (no user): titles and counts only,
// never who posted.
type RedditSource struct {
	ClientID, ClientSecret, Username string
	Subreddits                       []string
	TokenURL, Base                   string // for tests to replace
	Client                           *http.Client
}

func (s *RedditSource) Name() string { return Reddit }
func (s *RedditSource) Configured() bool {
	return s.ClientID != "" && s.ClientSecret != "" && len(s.Subreddits) > 0
}

// userAgent is the form Reddit asks API clients to name themselves in.
func (s *RedditSource) userAgent() string {
	by := s.Username
	if by == "" {
		by = "shadowline"
	}
	return "server:shadowline-questions:1.0 (by /u/" + by + ")"
}

func (s *RedditSource) token(ctx context.Context) (string, error) {
	tokenURL := s.TokenURL
	if tokenURL == "" {
		tokenURL = "https://www.reddit.com/api/v1/access_token"
	}
	form := url.Values{"grant_type": {"client_credentials"}}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, tokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.SetBasicAuth(s.ClientID, s.ClientSecret)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("User-Agent", s.userAgent())
	var body struct {
		AccessToken string `json:"access_token"`
		Error       string `json:"error"`
	}
	if err := doJSON(client(s.Client), req, &body); err != nil {
		return "", fmt.Errorf("reddit sign-in: %w", err)
	}
	if body.AccessToken == "" {
		return "", fmt.Errorf("reddit sign-in: %s", body.Error)
	}
	return body.AccessToken, nil
}

func (s *RedditSource) Fetch(ctx context.Context, since time.Time) ([]Item, error) {
	base := s.Base
	if base == "" {
		base = "https://oauth.reddit.com"
	}
	token, err := s.token(ctx)
	if err != nil {
		return nil, err
	}
	var out []Item
	for _, sub := range s.Subreddits {
		var listing struct {
			Data struct {
				Children []struct {
					Data struct {
						ID          string  `json:"id"`
						Title       string  `json:"title"`
						Permalink   string  `json:"permalink"`
						Score       int     `json:"score"`
						Comments    int     `json:"num_comments"`
						Over18      bool    `json:"over_18"`
						Stickied    bool    `json:"stickied"`
						Removed     *string `json:"removed_by_category"`
						CreatedUTC  float64 `json:"created_utc"`
						Distinguish *string `json:"distinguished"`
					} `json:"data"`
				} `json:"children"`
			} `json:"data"`
		}
		u := base + "/r/" + url.PathEscape(sub) + "/top?t=week&limit=100&raw_json=1"
		header := http.Header{"Authorization": {"Bearer " + token}, "User-Agent": {s.userAgent()}}
		err := getJSON(ctx, client(s.Client), u, header, &listing)
		var status *StatusError
		if errors.As(err, &status) && status.Status == http.StatusUnauthorized {
			// The token ran out mid-run: one more, once.
			if token, err = s.token(ctx); err == nil {
				header.Set("Authorization", "Bearer "+token)
				err = getJSON(ctx, client(s.Client), u, header, &listing)
			}
		}
		if err != nil {
			return out, fmt.Errorf("reddit r/%s: %w", sub, err)
		}
		for _, c := range listing.Data.Children {
			p := c.Data
			if p.Over18 || p.Stickied || p.Removed != nil || p.Distinguish != nil {
				continue
			}
			if p.CreatedUTC > 0 && time.Unix(int64(p.CreatedUTC), 0).Before(since) {
				continue
			}
			out = append(out, Item{
				Source: Reddit, ExternalID: p.ID, Text: strings.TrimSpace(p.Title), Lang: "en",
				URL: "https://www.reddit.com" + p.Permalink, Score: p.Score, Comments: p.Comments,
			})
		}
	}
	return out, nil
}

package questions

import (
	"context"
	"encoding/json"
	"fmt"
	"html"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// StackExchangeSource reads the most voted new questions of a Stack Exchange
// site — English Language Learners by default — through its public API. It
// needs no key; a key only raises the daily quota.
type StackExchangeSource struct {
	Sites  []string
	Key    string
	Base   string // https://api.stackexchange.com, for tests to replace
	Client *http.Client
}

func (s *StackExchangeSource) Name() string     { return StackExchange }
func (s *StackExchangeSource) Configured() bool { return len(s.Sites) > 0 }

func (s *StackExchangeSource) Fetch(ctx context.Context, since time.Time) ([]Item, error) {
	base := s.Base
	if base == "" {
		base = "https://api.stackexchange.com"
	}
	var out []Item
	for _, site := range s.Sites {
		q := url.Values{
			"site": {site}, "sort": {"votes"}, "order": {"desc"}, "pagesize": {"100"},
			"fromdate": {strconv.FormatInt(since.Unix(), 10)},
		}
		if s.Key != "" {
			q.Set("key", s.Key)
		}
		var body struct {
			Items []struct {
				QuestionID int64  `json:"question_id"`
				Title      string `json:"title"`
				Link       string `json:"link"`
				Score      int    `json:"score"`
				Views      int    `json:"view_count"`
				Answers    int    `json:"answer_count"`
				Closed     *int64 `json:"closed_date"`
			} `json:"items"`
			Backoff      int    `json:"backoff"`
			ErrorMessage string `json:"error_message"`
		}
		if err := getJSON(ctx, client(s.Client), base+"/2.3/questions?"+q.Encode(), nil, &body); err != nil {
			return out, fmt.Errorf("stack exchange %s: %w", site, err)
		}
		if body.ErrorMessage != "" {
			return out, fmt.Errorf("stack exchange %s: %s", site, body.ErrorMessage)
		}
		for _, it := range body.Items {
			if it.Closed != nil {
				continue
			}
			out = append(out, Item{
				Source: StackExchange, ExternalID: site + ":" + strconv.FormatInt(it.QuestionID, 10),
				Text: strings.TrimSpace(html.UnescapeString(it.Title)), Lang: "en", URL: it.Link,
				Score: it.Score, Views: it.Views, Comments: it.Answers,
			})
		}
		// The API asks to be left alone for a while; the next site waits.
		if body.Backoff > 0 {
			select {
			case <-ctx.Done():
				return out, ctx.Err()
			case <-time.After(time.Duration(min(body.Backoff, 30)) * time.Second):
			}
		}
	}
	return out, nil
}

func client(c *http.Client) *http.Client {
	if c != nil {
		return c
	}
	return &http.Client{Timeout: 30 * time.Second}
}

// getJSON GETs a URL and decodes its JSON, or says what came back instead.
func getJSON(ctx context.Context, c *http.Client, u string, header http.Header, into any) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return err
	}
	for k, v := range header {
		req.Header[k] = v
	}
	return doJSON(c, req, into)
}

func doJSON(c *http.Client, req *http.Request, into any) error {
	resp, err := c.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return &StatusError{Status: resp.StatusCode}
	}
	return json.NewDecoder(resp.Body).Decode(into)
}

// StatusError is an answer other than 200.
type StatusError struct{ Status int }

func (e *StatusError) Error() string { return fmt.Sprintf("HTTP %d", e.Status) }

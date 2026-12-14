package indexing

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
)

// IndexNow tells Bing, Yandex, Naver, Seznam and the other engines that share
// IndexNow about addresses that changed: added, edited or gone.
type IndexNow struct {
	// Endpoint is where pings go, https://api.indexnow.org/indexnow.
	Endpoint string
	Client   *http.Client
}

// Batch is the most addresses one ping may carry.
const Batch = 10_000

// Notify sends the addresses, all on host, proving the site's own key with
// the file at keyLocation.
func (n *IndexNow) Notify(ctx context.Context, key, keyLocation string, urls []string) error {
	if len(urls) == 0 {
		return nil
	}
	u, err := url.Parse(keyLocation)
	if err != nil {
		return err
	}
	c := n.Client
	if c == nil {
		c = http.DefaultClient
	}
	for start := 0; start < len(urls); start += Batch {
		end := min(start+Batch, len(urls))
		body, _ := json.Marshal(map[string]any{
			"host": u.Host, "key": key, "keyLocation": keyLocation, "urlList": urls[start:end],
		})
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, n.Endpoint, bytes.NewReader(body))
		if err != nil {
			return err
		}
		req.Header.Set("Content-Type", "application/json; charset=utf-8")
		res, err := c.Do(req)
		if err != nil {
			return err
		}
		raw, _ := io.ReadAll(io.LimitReader(res.Body, 4096))
		res.Body.Close()
		// 200: received; 202: received, the key still to be checked.
		if res.StatusCode != http.StatusOK && res.StatusCode != http.StatusAccepted {
			return fmt.Errorf("indexnow %d %s", res.StatusCode, strings.TrimSpace(string(raw)))
		}
	}
	return nil
}

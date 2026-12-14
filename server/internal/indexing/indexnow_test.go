package indexing

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestIndexNowSendsInBatchesOfTenThousand(t *testing.T) {
	var sizes []int
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			Host    string   `json:"host"`
			URLList []string `json:"urlList"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		if body.Host != "site.example" {
			t.Errorf("host %q", body.Host)
		}
		sizes = append(sizes, len(body.URLList))
		w.WriteHeader(http.StatusOK)
	}))
	defer srv.Close()
	urls := make([]string, Batch+1)
	for i := range urls {
		urls[i] = fmt.Sprintf("https://site.example/blog/%d", i)
	}
	n := &IndexNow{Endpoint: srv.URL}
	if err := n.Notify(context.Background(), "k", "https://site.example/blog/indexnow.txt", urls); err != nil {
		t.Fatal(err)
	}
	if len(sizes) != 2 || sizes[0] != Batch || sizes[1] != 1 {
		t.Fatalf("batches %v", sizes)
	}
	if err := n.Notify(context.Background(), "k", "https://site.example/blog/indexnow.txt", nil); err != nil || len(sizes) != 2 {
		t.Fatal("nothing to send sent something", err)
	}
}

func TestIndexNowRefusalIsAnError(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "key not valid", http.StatusForbidden)
	}))
	defer srv.Close()
	err := (&IndexNow{Endpoint: srv.URL}).Notify(context.Background(), "k", "https://site.example/blog/indexnow.txt", []string{"https://site.example/blog/"})
	if err == nil {
		t.Fatal("a refusal passed")
	}
}

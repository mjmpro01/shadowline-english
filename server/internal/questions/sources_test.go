package questions

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestStackExchangeQuestionsComeUnescapedAndOpenOnly(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/2.3/questions" || r.URL.Query().Get("site") != "ell" || r.URL.Query().Get("key") != "k" {
			t.Errorf("asked %s", r.URL)
		}
		_, _ = w.Write([]byte(`{"items":[
			{"question_id":1,"title":"Why &quot;on&quot; the bus but &quot;in&quot; the car?","link":"https://ell/q/1","score":12,"view_count":900,"answer_count":3},
			{"question_id":2,"title":"Closed one","link":"x","score":1,"closed_date":5}]}`))
	}))
	defer srv.Close()
	s := &StackExchangeSource{Sites: []string{"ell"}, Key: "k", Base: srv.URL}
	got, err := s.Fetch(context.Background(), time.Now().AddDate(0, 0, -7))
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].Text != `Why "on" the bus but "in" the car?` || got[0].ExternalID != "ell:1" || got[0].Views != 900 {
		t.Fatalf("%+v", got)
	}
}

func TestRedditSignsInAsTheAppAndKeepsOnlyOrdinaryPosts(t *testing.T) {
	var tokens atomic.Int32
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.Header.Get("User-Agent"), "server:shadowline-questions:1.0 (by /u/minh)") {
			t.Errorf("user agent %q", r.Header.Get("User-Agent"))
		}
		switch r.URL.Path {
		case "/token":
			id, secret, _ := r.BasicAuth()
			if id != "id" || secret != "secret" || r.FormValue("grant_type") != "client_credentials" {
				t.Errorf("sign-in %s %s %s", id, secret, r.FormValue("grant_type"))
			}
			n := tokens.Add(1)
			_ = json.NewEncoder(w).Encode(map[string]string{"access_token": "t" + string('0'+rune(n))})
		case "/r/EnglishLearning/top":
			// The first token has run out.
			if r.Header.Get("Authorization") == "Bearer t1" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			now := float64(time.Now().Unix())
			_ = json.NewEncoder(w).Encode(map[string]any{"data": map[string]any{"children": []any{
				map[string]any{"data": map[string]any{"id": "a", "title": "Affect vs effect?", "permalink": "/r/x/a", "score": 50, "num_comments": 9, "created_utc": now}},
				map[string]any{"data": map[string]any{"id": "b", "title": "nsfw", "over_18": true, "created_utc": now}},
				map[string]any{"data": map[string]any{"id": "c", "title": "Weekly thread", "stickied": true, "created_utc": now}},
				map[string]any{"data": map[string]any{"id": "d", "title": "gone", "removed_by_category": "moderator", "created_utc": now}},
			}}})
		default:
			t.Errorf("asked %s", r.URL.Path)
		}
	}))
	defer srv.Close()
	s := &RedditSource{ClientID: "id", ClientSecret: "secret", Username: "minh", Subreddits: []string{"EnglishLearning"},
		TokenURL: srv.URL + "/token", Base: srv.URL}
	got, err := s.Fetch(context.Background(), time.Now().AddDate(0, 0, -7))
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 1 || got[0].Text != "Affect vs effect?" || got[0].URL != "https://www.reddit.com/r/x/a" || got[0].Comments != 9 {
		t.Fatalf("%+v", got)
	}
	if tokens.Load() != 2 {
		t.Errorf("signed in %d times, want a second time after the 401", tokens.Load())
	}
	if (&RedditSource{}).Configured() {
		t.Error("no keys, but configured")
	}
}

func TestSearchConsoleReadsTheSitesQueriesAsTheServiceAccount(t *testing.T) {
	key, _ := rsa.GenerateKey(rand.Reader, 2048)
	pemKey := pem.EncodeToMemory(&pem.Block{Type: "RSA PRIVATE KEY", Bytes: x509.MarshalPKCS1PrivateKey(key)})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/token":
			if r.FormValue("grant_type") != "urn:ietf:params:oauth:grant-type:jwt-bearer" || r.FormValue("assertion") == "" {
				t.Errorf("token exchange %v", r.Form)
			}
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"access_token":"gsc","token_type":"Bearer","expires_in":3600}`))
		case strings.HasSuffix(r.URL.Path, "/searchAnalytics/query"):
			if r.Header.Get("Authorization") != "Bearer gsc" || !strings.Contains(r.URL.EscapedPath(), "sc-domain%3Asite.example") {
				t.Errorf("query %s %s", r.Header.Get("Authorization"), r.URL.EscapedPath())
			}
			_, _ = w.Write([]byte(`{"rows":[
				{"keys":["cách dùng since"],"clicks":3,"impressions":120,"position":8.5},
				{"keys":["since vs for"],"clicks":0,"impressions":40,"position":21}]}`))
		default:
			t.Errorf("asked %s", r.URL.Path)
		}
	}))
	defer srv.Close()
	file := filepath.Join(t.TempDir(), "gsc.json")
	creds, _ := json.Marshal(map[string]string{
		"type": "service_account", "client_email": "reader@project.iam.gserviceaccount.com",
		"private_key": string(pemKey), "private_key_id": "1", "token_uri": srv.URL + "/token",
	})
	_ = os.WriteFile(file, creds, 0o600)
	s := &SearchConsoleSource{CredentialsFile: file, Site: "sc-domain:site.example", Base: srv.URL}
	got, err := s.Fetch(context.Background(), time.Now().AddDate(0, 0, -30))
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[0].Lang != "vi" || got[0].Impressions != 120 || got[1].Lang != "en" {
		t.Fatalf("%+v", got)
	}
}

func TestLanguageOfAQuestion(t *testing.T) {
	for q, want := range map[string]string{"cách dùng since": "vi", "cach dung since": "vi", "since vs for": "en", "phan biet make va do": "vi"} {
		if got := LangOf(q); got != want {
			t.Errorf("%q → %s", q, got)
		}
	}
}

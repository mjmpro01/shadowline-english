package api_test

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/shadowline/server/internal/api"
	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/config"
	"github.com/shadowline/server/internal/db"
	"github.com/shadowline/server/internal/storage"
	"github.com/shadowline/server/internal/store"
)

// These tests run against a real Postgres, not a stand-in: the schema uses
// arrays, jsonb, enums and `for update skip locked`, none of which an in-memory
// substitute would reproduce faithfully enough to be worth trusting.
//
// Point TEST_DATABASE_URL at a database the test may create databases in.
func testDatabaseURL(t *testing.T) string {
	t.Helper()
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("set TEST_DATABASE_URL to run API tests against Postgres")
	}
	return url
}

type harness struct {
	t      *testing.T
	server *httptest.Server
	store  *store.Store
	// pool is for the few assertions that read a queue the Go server only ever
	// writes to — the workers that drain them are Python.
	pool     *pgxpool.Pool
	blobs    storage.Storage
	diskRoot string
	srv      *api.Server
}

// withRealProvider rebuilds the routes as a deployment would have them: no fake
// provider, and so no test-only routes.
func (h *harness) withRealProvider() {
	h.srv.Cfg.AuthFake = false
	h.srv.Provider = auth.NewGoogleProvider("id", "secret", h.srv.Cfg.OAuthRedirectURL)
	h.server.Config.Handler = h.srv.Routes()
}

// cutQueueDepth is how many clips are waiting for their video. The cutter
// itself is Python, and lives in ../../../scoring; from here the queue is only
// ever written, so depth is the whole of what these tests can check.
func (h *harness) cutQueueDepth(t *testing.T) int {
	t.Helper()
	n, err := h.store.CutQueueDepth(context.Background())
	if err != nil {
		t.Fatalf("read cut queue depth: %v", err)
	}
	return n
}

// transcribeQueueDepth is how many recordings are waiting for their words. The
// transcriber is Python and lives in ../../../scoring; from here the queue is
// only ever written.
func (h *harness) transcribeQueueDepth(t *testing.T) int {
	t.Helper()
	var n int
	err := h.pool.QueryRow(context.Background(),
		`select count(*)::int from transcribe_jobs where state = 'queued'`).Scan(&n)
	if err != nil {
		t.Fatalf("read transcribe queue depth: %v", err)
	}
	return n
}

// storeTranscript writes what the transcriber would have written, so the API
// can be checked against a transcript without a Whisper model on disk.
// storeTranscript is the transcriber finishing: the words are written and the
// job goes, in that order and together, exactly as TranscribeQueue.complete does
// it. Leaving the job behind would leave every reader of it — the studio, the
// upload history — saying the words were still coming.
func (h *harness) storeTranscript(t *testing.T, sourceID string) {
	t.Helper()
	ctx := context.Background()
	_, err := h.pool.Exec(ctx, `
		insert into transcripts (source_id, words, language)
		values ($1, $2, 'en')`, sourceID, []byte(`[
			{"start": 0.1, "end": 0.45, "text": "One", "ipa": "ˈwʌn"},
			{"start": 0.5, "end": 0.9,  "text": "step", "ipa": "ˈstɛp"}
		]`))
	if err != nil {
		t.Fatalf("store transcript: %v", err)
	}
	if _, err := h.pool.Exec(ctx,
		`delete from transcribe_jobs where source_id = $1`, sourceID); err != nil {
		t.Fatalf("clear the transcribe job for %s: %v", sourceID, err)
	}
}

// dubQueueDepth is how many takes are waiting to be muxed onto their clip. The
// dubber itself is Python and lives in ../../../scoring.
func (h *harness) dubQueueDepth(t *testing.T) int {
	t.Helper()
	n, err := h.store.DubQueueDepth(context.Background())
	if err != nil {
		t.Fatalf("read dub queue depth: %v", err)
	}
	return n
}

// attachDub puts an object where a finished dub would have left one, and
// records it the way the dubber does.
func (h *harness) attachDub(t *testing.T, takeID string) {
	t.Helper()
	ctx := context.Background()
	key := "dub/" + takeID + "/dub.mp4"
	if err := h.blobs.Put(ctx, storage.Takes, key, strings.NewReader("dub"), -1, "video/mp4"); err != nil {
		t.Fatalf("store dub: %v", err)
	}
	if _, err := h.pool.Exec(ctx, `update takes set dub_key = $2 where id = $1`, takeID, key); err != nil {
		t.Fatalf("record dub key: %v", err)
	}
}

// attachVideo puts an object where a finished cut would have left one, and
// records it on the clip the way the cutter does.
// cutSound stands in for the cutter making a clip's sound, which it does for
// every clip with a stored source now: the key is written and, when nothing
// else is owed, the job goes.
func (h *harness) cutSound(t *testing.T, clipID string) {
	t.Helper()
	ctx := context.Background()
	id, err := uuid.Parse(clipID)
	if err != nil {
		t.Fatalf("parse clip id: %v", err)
	}
	key := "clip/" + clipID + "/cut.wav"
	if err := h.blobs.Put(ctx, storage.Clips, key, bytes.NewReader(silentWAV(1.0)), -1, "audio/wav"); err != nil {
		t.Fatalf("store clip sound: %v", err)
	}
	if err := h.store.SetClipAudioKey(ctx, id, key); err != nil {
		t.Fatalf("record clip sound key: %v", err)
	}
}

func (h *harness) attachVideo(t *testing.T, clipID string) {
	t.Helper()
	ctx := context.Background()
	id, err := uuid.Parse(clipID)
	if err != nil {
		t.Fatalf("parse clip id: %v", err)
	}
	key := "clip/" + clipID + "/cut.mp4"
	if err := h.blobs.Put(ctx, storage.Clips, key, strings.NewReader("cut"), -1, "video/mp4"); err != nil {
		t.Fatalf("store clip video: %v", err)
	}
	if err := h.store.SetClipVideoKey(ctx, id, key); err != nil {
		t.Fatalf("record clip video key: %v", err)
	}
}

// newHarness builds a server on its own database, copied from the migrated
// template, so tests neither see each other's rows nor depend on the order
// they run in.
func newHarness(t *testing.T) *harness {
	t.Helper()
	ctx := context.Background()
	adminURL := testDatabaseURL(t)

	tmpl, err := migratedTemplate(adminURL)
	if err != nil {
		t.Fatalf("%v", err)
	}

	name := fmt.Sprintf("shadowline_test_%d", time.Now().UnixNano())
	admin, err := db.Open(ctx, adminURL)
	if err != nil {
		t.Fatalf("connect to %s: %v", adminURL, err)
	}
	if _, err := admin.Exec(ctx, "create database "+name+" template "+tmpl); err != nil {
		admin.Close()
		t.Fatalf("create test database: %v", err)
	}
	admin.Close()

	dsn := replaceDatabase(adminURL, name)
	pool, err := db.Open(ctx, dsn)
	if err != nil {
		t.Fatalf("connect to test database: %v", err)
	}

	st := store.New(pool)
	signer := auth.NewSigner(strings.Repeat("k", 32))
	diskRoot := t.TempDir()
	blobs, err := storage.NewDisk(diskRoot, "http://127.0.0.1/files",
		func(b storage.Bucket, key string, exp time.Time) string {
			return signer.SignPath(string(b), key, exp)
		})
	if err != nil {
		t.Fatalf("disk storage: %v", err)
	}

	cfg := config.Config{
		SessionSecret:    strings.Repeat("k", 32),
		AuthFake:         true,
		AdminEmails:      map[string]bool{"admin@example.com": true},
		OAuthRedirectURL: "http://127.0.0.1/auth/google/callback",
		AppOrigin:        "http://localhost:5173",
		SiteOrigin:       "https://site.example",
		DiskRoot:         "unused",
	}

	srv := &api.Server{
		Cfg:      cfg,
		Store:    st,
		Storage:  blobs,
		Sessions: &auth.Manager{Store: st},
		Signer:   signer,
		Provider: auth.NewFakeProvider(cfg.OAuthRedirectURL),
		Log:      slog.New(slog.NewTextHandler(io.Discard, nil)),
	}

	h := &harness{t: t, store: st, pool: pool, blobs: blobs, diskRoot: diskRoot, srv: srv}
	ts := httptest.NewServer(srv.Routes())
	t.Cleanup(func() {
		ts.Close()
		pool.Close()
		// The database is left behind on purpose when a test fails: being able
		// to open it afterwards is worth more than a tidy server.
		if !t.Failed() {
			if a, err := db.Open(ctx, adminURL); err == nil {
				_, _ = a.Exec(ctx, "drop database "+name+" with (force)")
				a.Close()
			}
		}
	})

	h.server = ts
	return h
}

func replaceDatabase(dsn, name string) string {
	u, err := url.Parse(dsn)
	if err != nil {
		return dsn
	}
	u.Path = "/" + name
	return u.String()
}

// client is a signed-in browser: a cookie jar plus the helpers the tests use.
type client struct {
	t    *testing.T
	base string
	http *http.Client
}

func (h *harness) anonymous() *client {
	jar, _ := cookiejar.New(nil)
	return &client{t: h.t, base: h.server.URL, http: &http.Client{
		Jar: jar,
		// Stop at the redirect so a test can assert where it points.
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
}

// login walks the whole OAuth round trip against the fake provider, rather than
// inserting a session row: the handler's state and PKCE checks are part of what
// these tests are for.
func (h *harness) login(email string) *client {
	h.t.Helper()
	c := h.anonymous()

	resp := c.do("GET", "/auth/google/start?email="+url.QueryEscape(email), "", nil)
	if resp.StatusCode != http.StatusFound {
		h.t.Fatalf("auth start: got %d, want 302", resp.StatusCode)
	}
	location := resp.Header.Get("Location")
	resp.Body.Close()

	u, err := url.Parse(location)
	if err != nil {
		h.t.Fatalf("parse callback url %q: %v", location, err)
	}
	resp = c.do("GET", "/auth/google/callback?"+u.RawQuery, "", nil)
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusFound {
		h.t.Fatalf("auth callback: got %d, want 302", resp.StatusCode)
	}
	return c
}

func (c *client) do(method, path, contentType string, body io.Reader) *http.Response {
	c.t.Helper()
	req, err := http.NewRequest(method, c.base+path, body)
	if err != nil {
		c.t.Fatalf("build request: %v", err)
	}
	if contentType != "" {
		req.Header.Set("Content-Type", contentType)
	}
	resp, err := c.http.Do(req)
	if err != nil {
		c.t.Fatalf("%s %s: %v", method, path, err)
	}
	return resp
}

func (c *client) json(method, path string, body any) *http.Response {
	c.t.Helper()
	if body == nil {
		return c.do(method, path, "", nil)
	}
	raw, err := json.Marshal(body)
	if err != nil {
		c.t.Fatalf("encode body: %v", err)
	}
	return c.do(method, path, "application/json", strings.NewReader(string(raw)))
}

// expect asserts the status and decodes the body, failing with the server's own
// error message rather than a bare status code.
func expect[T any](t *testing.T, resp *http.Response, want int) T {
	t.Helper()
	defer resp.Body.Close()

	raw, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != want {
		t.Fatalf("got %d, want %d: %s", resp.StatusCode, want, strings.TrimSpace(string(raw)))
	}
	var out T
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &out); err != nil {
			t.Fatalf("decode %T: %v (body: %s)", out, err, raw)
		}
	}
	return out
}

// everyClip is what the library holds, through the one screen whose job that
// is.
//
// There is no longer an endpoint that hands out the whole library — that is
// the change these tests are written against — so a test that wants to know
// what got published asks the studio's clip manager, as an admin, and pages
// through it the way the studio does.
func everyClip(t *testing.T, admin *client) []clipJSON {
	t.Helper()
	var page struct {
		Clips []clipJSON `json:"clips"`
		Total int        `json:"total"`
	}
	all := []clipJSON{}
	for offset := 0; ; offset += 200 {
		page = expect[struct {
			Clips []clipJSON `json:"clips"`
			Total int        `json:"total"`
		}](t, admin.do("GET", fmt.Sprintf("/api/admin/clips?limit=200&offset=%d", offset), "", nil),
			http.StatusOK)
		all = append(all, page.Clips...)
		if len(all) >= page.Total || len(page.Clips) == 0 {
			return all
		}
	}
}

// scoreTake writes a score the way the Python worker would. That worker does
// not run in these tests, and some of what the server decides — which clip to
// offer next, above all — is decided from scores.
func (h *harness) scoreTake(t *testing.T, clipID string, score int) {
	t.Helper()
	_, err := h.pool.Exec(context.Background(), `
		update takes set score = $2, status = 'scored'
		where clip_id = $1`, clipID, score)
	if err != nil {
		t.Fatalf("score the take on clip %s: %v", clipID, err)
	}
}

func expectStatus(t *testing.T, resp *http.Response, want int) {
	t.Helper()
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != want {
		t.Fatalf("got %d, want %d: %s", resp.StatusCode, want, strings.TrimSpace(string(raw)))
	}
}

// countObjects walks the disk-storage root. Object storage is where audio is
// meant to be deleted as well as written, and counting files is the only way to
// prove a delete actually happened.
func countObjects(t *testing.T, h *harness) int {
	t.Helper()
	n := 0
	err := filepath.WalkDir(h.diskRoot, func(_ string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if !d.IsDir() {
			n++
		}
		return nil
	})
	if err != nil {
		t.Fatalf("walk object store: %v", err)
	}
	return n
}

// silentWAV builds a 16-bit mono WAV of the given length. The contents do not
// matter to the API — only the worker looks inside — so silence keeps the tests
// fast and their intent clear.
func silentWAV(seconds float64) []byte {
	const rate = 16000
	samples := int(seconds * rate)
	dataLen := samples * 2

	var b bytes.Buffer
	b.WriteString("RIFF")
	binary.Write(&b, binary.LittleEndian, uint32(36+dataLen))
	b.WriteString("WAVEfmt ")
	binary.Write(&b, binary.LittleEndian, uint32(16))   // PCM chunk size
	binary.Write(&b, binary.LittleEndian, uint16(1))    // PCM
	binary.Write(&b, binary.LittleEndian, uint16(1))    // mono
	binary.Write(&b, binary.LittleEndian, uint32(rate)) // sample rate
	binary.Write(&b, binary.LittleEndian, uint32(rate*2))
	binary.Write(&b, binary.LittleEndian, uint16(2))  // block align
	binary.Write(&b, binary.LittleEndian, uint16(16)) // bits
	b.WriteString("data")
	binary.Write(&b, binary.LittleEndian, uint32(dataLen))
	b.Write(make([]byte, dataLen))
	return b.Bytes()
}

// giveUpTranscribing is what the transcriber does after its last attempt: the
// job stays, marked failed and carrying the reason, and no transcript is
// written. That is what makes the studio stop promising words and say why.
func (h *harness) giveUpTranscribing(t *testing.T, sourceID, reason string) {
	t.Helper()
	if _, err := h.pool.Exec(context.Background(), `
		update transcribe_jobs
		set state = 'failed', attempts = 3, error = $2, locked_at = null
		where source_id = $1`, sourceID, reason); err != nil {
		t.Fatalf("give up transcribing %s: %v", sourceID, err)
	}
}

// dropTranscribeJob is giving up as the transcriber did before failed jobs were
// kept: no job and no transcript, and no reason left anywhere.
func (h *harness) dropTranscribeJob(t *testing.T, sourceID string) {
	t.Helper()
	if _, err := h.pool.Exec(context.Background(),
		`delete from transcribe_jobs where source_id = $1`, sourceID); err != nil {
		t.Fatalf("drop the transcribe job for %s: %v", sourceID, err)
	}
}

// startTranscribing is the transcriber claiming a source's job.
func (h *harness) startTranscribing(t *testing.T, sourceID string) {
	t.Helper()
	if _, err := h.pool.Exec(context.Background(), `
		update transcribe_jobs set state = 'running', attempts = attempts + 1, locked_at = now()
		where source_id = $1`, sourceID); err != nil {
		t.Fatalf("start transcribing %s: %v", sourceID, err)
	}
}

// transcriberBeat is the transcriber's heartbeat, as seen `ago` in the past.
func (h *harness) transcriberBeat(t *testing.T, ago time.Duration, busy bool) {
	t.Helper()
	if _, err := h.pool.Exec(context.Background(), `
		insert into worker_heartbeats (service, seen_at, busy)
		values ('transcribing', now() - $1::interval, $2)
		on conflict (service) do update set seen_at = excluded.seen_at, busy = excluded.busy`,
		fmt.Sprintf("%d seconds", int(ago.Seconds())), busy); err != nil {
		t.Fatalf("write a transcriber heartbeat: %v", err)
	}
}

// giveUpCutting is what the cutter does after its last attempt on every clip
// of a recording: the job stays, marked failed and carrying the reason.
func (h *harness) giveUpCutting(t *testing.T, sourceID, reason string) {
	t.Helper()
	if _, err := h.pool.Exec(context.Background(), `
		update cut_jobs set state = 'failed', attempts = 3, error = $2, locked_at = null
		where clip_id in (select id from clips where source_id = $1)`, sourceID, reason); err != nil {
		t.Fatalf("give up cutting %s: %v", sourceID, err)
	}
}

// dropCutJobs is the cutter giving up on every clip of a recording. It costs
// them their picture and nothing else: video_key stays null, which every screen
// already copes with because that is what an audio upload looks like.
func (h *harness) dropCutJobs(t *testing.T, sourceID string) {
	t.Helper()
	if _, err := h.pool.Exec(context.Background(), `
		delete from cut_jobs
		where clip_id in (select id from clips where source_id = $1)`, sourceID); err != nil {
		t.Fatalf("drop the cut jobs for %s: %v", sourceID, err)
	}
}

// failUpload is a transfer that died: the row says so and carries the reason,
// which is the whole point of writing it before the bytes.
func (h *harness) failUpload(t *testing.T, id, reason string) {
	t.Helper()
	if _, err := h.pool.Exec(context.Background(),
		`update clip_sources set upload_state = 'failed', error = $2 where id = $1`,
		id, reason); err != nil {
		t.Fatalf("fail the upload %s: %v", id, err)
	}
}

// recordScoredTake records a take through the API and scores it the way the
// worker would, with the four metrics as given.
func (h *harness) recordScoredTake(t *testing.T, c *client, clipID string, score float64, metrics map[string]float64) {
	t.Helper()
	take := record(t, c, clipID)
	raw, err := json.Marshal(metrics)
	if err != nil {
		t.Fatalf("encode metrics: %v", err)
	}
	if _, err := h.pool.Exec(context.Background(), `
		update takes set score = $2, scores = $3, status = 'scored'
		where id = $1`, take.ID, score, raw); err != nil {
		t.Fatalf("score take %s: %v", take.ID, err)
	}
}

// expectCode is expectStatus for an error a learner can meet, which also names
// a code: the app translates by the code, not by the English sentence.
func expectCode(t *testing.T, resp *http.Response, status int, code string) {
	t.Helper()
	defer resp.Body.Close()
	raw, _ := io.ReadAll(resp.Body)
	if resp.StatusCode != status {
		t.Fatalf("got %d, want %d: %s", resp.StatusCode, status, strings.TrimSpace(string(raw)))
	}
	var body struct{ Error, Code string }
	if err := json.Unmarshal(raw, &body); err != nil || body.Code != code || body.Error == "" {
		t.Fatalf("want code %q and a message, got %s", code, strings.TrimSpace(string(raw)))
	}
}

package importer

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/url"
	"os"
	"path"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/shadowline/server/internal/db"
	"github.com/shadowline/server/internal/remote"
	"github.com/shadowline/server/internal/remote/remotetest"
	"github.com/shadowline/server/internal/secretbox"
	"github.com/shadowline/server/internal/storage"
	"github.com/shadowline/server/internal/store"
)

// memRemote is a file server in memory: paths to contents, folders implied.
type memRemote struct {
	mu    sync.Mutex
	files map[string][]byte
	dirs  map[string]bool
}

func newMem(files map[string]string) *memRemote {
	m := &memRemote{files: map[string][]byte{}, dirs: map[string]bool{"/": true}}
	for p, body := range files {
		m.files[p] = []byte(body)
		for d := path.Dir(p); d != "/"; d = path.Dir(d) {
			m.dirs[d] = true
		}
	}
	return m
}

func (m *memRemote) List(dir string) ([]remote.Entry, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if !m.dirs[dir] {
		return nil, fmt.Errorf("%s: file does not exist", dir)
	}
	seen := map[string]remote.Entry{}
	for p, body := range m.files {
		if path.Dir(p) == dir {
			seen[p] = remote.Entry{Path: p, Name: path.Base(p), Size: int64(len(body))}
		}
	}
	for d := range m.dirs {
		if d != dir && path.Dir(d) == dir {
			seen[d] = remote.Entry{Path: d, Name: path.Base(d), Dir: true}
		}
	}
	out := make([]remote.Entry, 0, len(seen))
	for _, e := range seen {
		out = append(out, e)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Path < out[j].Path })
	return out, nil
}

func (m *memRemote) Open(p string) (io.ReadCloser, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	body, ok := m.files[p]
	if !ok {
		return nil, fmt.Errorf("%s: no such file", p)
	}
	return io.NopCloser(bytes.NewReader(body)), nil
}

func (m *memRemote) Put(p string, r io.Reader) error {
	body, err := io.ReadAll(r)
	m.mu.Lock()
	defer m.mu.Unlock()
	if !m.dirs[path.Dir(p)] {
		return fmt.Errorf("%s: no such folder", path.Dir(p))
	}
	m.files[p] = body
	return err
}

func (m *memRemote) Rename(from, to string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	body, ok := m.files[from]
	if !ok || !m.dirs[path.Dir(to)] {
		return fmt.Errorf("rename %s: no such file or folder", from)
	}
	delete(m.files, from)
	m.files[to] = body
	return nil
}

func (m *memRemote) Remove(p string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.files, p)
	return nil
}

func (m *memRemote) MkdirAll(dir string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	for d := dir; d != "/"; d = path.Dir(d) {
		m.dirs[d] = true
	}
	return nil
}

func (m *memRemote) Close() error { return nil }

func (m *memRemote) has(p string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	_, ok := m.files[p]
	return ok
}

func (m *memRemote) read(p string) string {
	m.mu.Lock()
	defer m.mu.Unlock()
	return string(m.files[p])
}

type fixture struct {
	im   *Importer
	mem  *memRemote
	pool *pgxpool.Pool
	st   *store.Store
}

// newFixture is an importer on a fresh database, reading from mem, set up as
// an SFTP server with a password.
func newFixture(t *testing.T, mem *memRemote) *fixture {
	t.Helper()
	ctx := context.Background()
	adminURL := os.Getenv("TEST_DATABASE_URL")
	if adminURL == "" {
		t.Skip("set TEST_DATABASE_URL to run the importer against Postgres")
	}
	name := fmt.Sprintf("shadowline_import_%d", time.Now().UnixNano())
	admin, err := db.Open(ctx, adminURL)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := admin.Exec(ctx, "create database "+name); err != nil {
		t.Fatal(err)
	}
	admin.Close()
	u, _ := url.Parse(adminURL)
	u.Path = "/" + name
	pool, err := db.Open(ctx, u.String())
	if err != nil {
		t.Fatal(err)
	}
	if err := db.Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pool.Close()
		if a, err := db.Open(context.Background(), adminURL); err == nil {
			_, _ = a.Exec(context.Background(), "drop database if exists "+name)
			a.Close()
		}
	})
	blobs, err := storage.NewDisk(t.TempDir(), "http://x/files", func(storage.Bucket, string, time.Time) string { return "" })
	if err != nil {
		t.Fatal(err)
	}
	box, _ := secretbox.New(strings.Repeat("k", 32), SecretPurpose)
	st := store.New(pool)
	sealed, _ := box.Seal("hunter2")
	if err := st.SaveImportSettings(ctx, store.ImportSettings{
		Protocol: "sftp", Host: "files.example", Port: 22, Username: "shadow", SecretKind: "password",
		TLSMode: "explicit", HostKey: "SHA256:abc", Inbox: "/inbox", Processing: "/processing", Done: "/done",
		Failed: "/failed", DefaultSeries: "Imported", PollSeconds: 300,
	}, sealed, uuid.Nil); err != nil {
		t.Fatal(err)
	}
	f := &fixture{mem: mem, pool: pool, st: st}
	f.im = &Importer{
		Store: st, Storage: blobs, Box: box, Log: slog.New(slog.NewTextHandler(io.Discard, nil)),
		Dial: func(_ context.Context, c remote.Config) (remote.Remote, error) {
			if c.Password != "hunter2" || c.HostKey != "SHA256:abc" {
				return nil, fmt.Errorf("signed in with %+v", c)
			}
			return mem, nil
		},
	}
	return f
}

func (f *fixture) run(t *testing.T) {
	t.Helper()
	if err := f.im.RunOnce(context.Background()); err != nil {
		t.Fatalf("pass: %v", err)
	}
}

func (f *fixture) imports(t *testing.T) []store.RemoteImport {
	t.Helper()
	rows, err := f.pool.Query(context.Background(), `select state, series, episode, clips, error, remote_path from remote_imports order by created_at`)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var out []store.RemoteImport
	for rows.Next() {
		var r store.RemoteImport
		if err := rows.Scan(&r.State, &r.Series, &r.Episode, &r.Clips, &r.Error, &r.RemotePath); err != nil {
			t.Fatal(err)
		}
		out = append(out, r)
	}
	return out
}

// transcribe does the transcriber's part for every recording waiting for it.
func (f *fixture) transcribe(t *testing.T, words string) {
	t.Helper()
	ctx := context.Background()
	if _, err := f.pool.Exec(ctx, `
		insert into transcripts (source_id, words, language)
		select source_id, $1::jsonb, 'en' from transcribe_jobs`, words); err != nil {
		t.Fatal(err)
	}
	if _, err := f.pool.Exec(ctx, `delete from transcribe_jobs`); err != nil {
		t.Fatal(err)
	}
}

// cut does the cutter's part: every clip gets its sound and picture.
func (f *fixture) cut(t *testing.T) {
	t.Helper()
	ctx := context.Background()
	if _, err := f.pool.Exec(ctx, `update clips set audio_key = 'a.wav', video_key = 'v.mp4' where source_id is not null`); err != nil {
		t.Fatal(err)
	}
	if _, err := f.pool.Exec(ctx, `delete from cut_jobs`); err != nil {
		t.Fatal(err)
	}
}

const twoSentences = `[
	{"start": 0.2, "end": 0.5, "text": "Hello", "ipa": "həˈloʊ"},
	{"start": 0.6, "end": 1.4, "text": "everyone.", "ipa": "ˈɛvriwʌn"},
	{"start": 2.5, "end": 2.8, "text": "Welcome", "ipa": "ˈwɛlkəm"},
	{"start": 2.9, "end": 3.1, "text": "to", "ipa": "tu"},
	{"start": 3.2, "end": 3.6, "text": "class.", "ipa": "klæs"}
]`

func TestAVideoDroppedInTheInboxBecomesPublishedClips(t *testing.T) {
	mem := newMem(map[string]string{
		"/inbox/Friends S1/Episode_01.mp4": "a video",
		"/inbox/loose talk.mov":            "another",
		"/inbox/notes.txt":                 "not a video",
	})
	f := newFixture(t, mem)
	ctx := context.Background()

	f.run(t)
	if !mem.has("/processing/Friends S1/Episode_01.mp4") || !mem.has("/processing/Imported/loose talk.mov") {
		t.Fatalf("not taken to processing: %v", mem.files)
	}
	if !mem.has("/inbox/notes.txt") {
		t.Fatal("a file that is not a video was taken")
	}
	got := f.imports(t)
	if len(got) != 2 || got[0].State != store.ImportTranscribing {
		t.Fatalf("imports: %+v", got)
	}
	var title, from, state string
	var published bool
	if err := f.pool.QueryRow(ctx, `select title, imported_from, upload_state, published from clip_sources
		where imported_from like '%Friends%'`).Scan(&title, &from, &state, &published); err != nil {
		t.Fatal(err)
	}
	if title != "Episode 01" || from != "/inbox/Friends S1/Episode_01.mp4" || state != "stored" || published {
		t.Fatalf("the recording: %q %q %q %v", title, from, state, published)
	}

	// Waiting on the transcriber: nothing moves.
	f.run(t)
	if f.imports(t)[0].State != store.ImportTranscribing {
		t.Fatal("moved on before the words were in")
	}

	f.transcribe(t, twoSentences)
	f.run(t)
	var clips int
	var series string
	if err := f.pool.QueryRow(ctx, `select count(*)::int, min(p.title) from clips c
		join playlists p on p.id = c.playlist_id where p.title = 'Friends S1'`).Scan(&clips, &series); err != nil {
		t.Fatal(err)
	}
	if clips != 2 || series != "Friends S1" {
		t.Fatalf("%d clips in %q", clips, series)
	}
	var caption, ts string
	if err := f.pool.QueryRow(ctx, `select captions->0->>'text', timestamp_label from clips
		where playlist = 'Friends S1' order by start_seconds limit 1`).Scan(&caption, &ts); err != nil {
		t.Fatal(err)
	}
	if caption != "Hello everyone." || ts != "0:00–0:01" {
		t.Fatalf("the first clip: %q %q", caption, ts)
	}
	if err := f.pool.QueryRow(ctx, `select published from clip_sources where imported_from like '%Friends%'`).Scan(&published); err != nil || !published {
		t.Fatal("the episode is not published")
	}
	if got := f.imports(t)[0]; got.State != store.ImportCutting || got.Clips != 2 {
		t.Fatalf("after cutting: %+v", got)
	}

	f.cut(t)
	f.run(t)
	if !mem.has("/done/Friends S1/Episode_01.mp4") || mem.has("/processing/Friends S1/Episode_01.mp4") {
		t.Fatalf("not moved to done: %v", mem.files)
	}
	if got := f.imports(t)[0]; got.State != store.ImportDone {
		t.Fatalf("done: %+v", got)
	}

	// A second pass takes nothing twice.
	f.run(t)
	if n := len(f.imports(t)); n != 2 {
		t.Fatalf("%d imports after another pass", n)
	}
}

func TestAFileThatCannotBeTranscribedGoesToFailedWithWhy(t *testing.T) {
	mem := newMem(map[string]string{"/inbox/Talks/silence.mp4": "quiet"})
	f := newFixture(t, mem)
	f.run(t)
	if _, err := f.pool.Exec(context.Background(),
		`update transcribe_jobs set state = 'failed', error = 'no speech found'`); err != nil {
		t.Fatal(err)
	}
	f.run(t)
	if !mem.has("/failed/Talks/silence.mp4") {
		t.Fatalf("not moved to failed: %v", mem.files)
	}
	if note := mem.read("/failed/Talks/silence.mp4.txt"); !strings.Contains(note, "could not be transcribed: no speech found") {
		t.Fatalf("the note: %q", note)
	}
	if got := f.imports(t)[0]; got.State != store.ImportFailed || !strings.Contains(got.Error, "no speech") {
		t.Fatalf("the import: %+v", got)
	}
}

func TestAFileStillUploadingIsLeftAlone(t *testing.T) {
	mem := newMem(map[string]string{"/inbox/Talks/big.mp4": "half"})
	f := newFixture(t, mem)
	f.im.Settle = time.Second
	f.im.Sleep = func(context.Context, time.Duration) {
		// The upload carries on while the importer waits.
		mem.mu.Lock()
		mem.files["/inbox/Talks/big.mp4"] = []byte("half and the rest")
		mem.mu.Unlock()
	}
	f.run(t)
	if !mem.has("/inbox/Talks/big.mp4") || len(f.imports(t)) != 0 {
		t.Fatal("a growing file was taken")
	}
	f.im.Sleep = func(context.Context, time.Duration) {}
	f.run(t)
	if mem.has("/inbox/Talks/big.mp4") || len(f.imports(t)) != 1 {
		t.Fatal("a settled file was not taken")
	}
}

func TestAFileLeftInProcessingIsTakenAgain(t *testing.T) {
	// An importer stopped between moving the file and recording it.
	mem := newMem(map[string]string{"/processing/Talks/stranded.mp4": "video"})
	mem.dirs["/inbox"] = true
	f := newFixture(t, mem)
	f.run(t)
	got := f.imports(t)
	if len(got) != 1 || got[0].State != store.ImportTranscribing || got[0].RemotePath != "/inbox/Talks/stranded.mp4" {
		t.Fatalf("imports: %+v", got)
	}
	f.run(t)
	if n := len(f.imports(t)); n != 1 {
		t.Fatalf("taken %d times", n)
	}
}

func TestNoServerSetUpIsNotAnError(t *testing.T) {
	f := newFixture(t, newMem(nil))
	if _, err := f.pool.Exec(context.Background(), `delete from remote_import_settings`); err != nil {
		t.Fatal(err)
	}
	if err := f.im.RunOnce(context.Background()); err != ErrNotSetUp {
		t.Fatalf("got %v", err)
	}
}

func TestNames(t *testing.T) {
	for name, want := range map[string]string{
		"Episode_01.mp4":         "Episode 01",
		"S01E02 - The Pilot.mkv": "S01E02 – The Pilot",
		"  spaced   out  .webm":  "spaced out",
		"lesson.final.v2.MP4":    "lesson.final.v2",
	} {
		if got := EpisodeTitle(name); got != want {
			t.Errorf("%q: %q, want %q", name, got, want)
		}
	}
	if !IsVideo("a.MOV") || !IsVideo("b.m4a") || IsVideo("c.txt") || IsVideo("d") {
		t.Error("which files are videos")
	}
	if got := Timestamp(65.4, 72.9); got != "1:05–1:12" {
		t.Errorf("timestamp %q", got)
	}
}

// The same import over a real SFTP connection: the renames and the notes
// travel through SSH, not a map.
func TestAnImportOverSFTP(t *testing.T) {
	server, err := remotetest.StartSFTP("127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer server.Close()
	if err := server.Put("/inbox/Talks/first.mp4", "a video"); err != nil {
		t.Fatal(err)
	}
	f := newFixture(t, newMem(nil))
	sealed, _ := f.im.Box.Seal(remotetest.Password)
	if err := f.st.SaveImportSettings(context.Background(), store.ImportSettings{
		Protocol: "sftp", Host: server.Host, Port: server.Port, Username: remotetest.Username,
		SecretKind: "password", TLSMode: "explicit", HostKey: server.HostKey, Inbox: "/inbox",
		Processing: "/processing", Done: "/done", Failed: "/failed", DefaultSeries: "Imported", PollSeconds: 300,
	}, sealed, uuid.Nil); err != nil {
		t.Fatal(err)
	}
	f.im.Dial = remote.Dial

	f.run(t)
	if !server.Exists("/processing/Talks/first.mp4") || server.Exists("/inbox/Talks/first.mp4") {
		t.Fatal("not taken over SFTP")
	}
	f.transcribe(t, twoSentences)
	f.run(t)
	f.cut(t)
	f.run(t)
	if !server.Exists("/done/Talks/first.mp4") {
		t.Fatal("not moved to done over SFTP")
	}
	if got := f.imports(t); len(got) != 1 || got[0].State != store.ImportDone || got[0].Clips != 2 {
		t.Fatalf("imports: %+v", got)
	}
}

// down makes the file server refuse every connection until up is called.
func (f *fixture) down() (up func()) {
	dial := f.im.Dial
	f.im.Dial = func(context.Context, remote.Config) (remote.Remote, error) {
		return nil, errors.New("connection refused")
	}
	return func() { f.im.Dial = dial }
}

func TestAServerThatIsDownHoldsBackNoClips(t *testing.T) {
	mem := newMem(map[string]string{"/inbox/Friends/Blues.mp4": "a video"})
	f := newFixture(t, mem)
	f.run(t)
	f.transcribe(t, twoSentences)

	up := f.down()
	if err := f.im.RunOnce(context.Background()); err == nil || !strings.Contains(err.Error(), "connection refused") {
		t.Fatalf("a pass with the server down: %v", err)
	}
	if got := f.imports(t)[0]; got.State != store.ImportCutting || got.Clips != 2 {
		t.Fatalf("not cut while the server was down: %+v", got)
	}

	// Back up, the file goes to done once the cutter has finished.
	up()
	f.cut(t)
	f.run(t)
	if !mem.has("/done/Friends/Blues.mp4") {
		t.Fatalf("not moved to done: %v", mem.files)
	}
}

func TestAFailureWaitsForTheServerToMoveTheFile(t *testing.T) {
	mem := newMem(map[string]string{"/inbox/Friends/Breaking news.mp4": "no sound"})
	f := newFixture(t, mem)
	f.run(t)
	if _, err := f.pool.Exec(context.Background(),
		`update transcribe_jobs set state = 'failed', error = 'the file has no sound track'`); err != nil {
		t.Fatal(err)
	}

	up := f.down()
	_ = f.im.RunOnce(context.Background())
	if got := f.imports(t)[0]; got.State != store.ImportTranscribing {
		t.Fatalf("gave up with nowhere to move the file: %+v", got)
	}

	up()
	f.run(t)
	if note := mem.read("/failed/Friends/Breaking news.mp4.txt"); !strings.Contains(note, "no sound track") {
		t.Fatalf("the note: %q (%v)", note, mem.files)
	}
	if got := f.imports(t)[0]; got.State != store.ImportFailed {
		t.Fatalf("the import: %+v", got)
	}
}

func TestATranscriptWithNoLinesFailsOnceTheServerIsBack(t *testing.T) {
	mem := newMem(map[string]string{"/inbox/Talks/hum.mp4": "music"})
	f := newFixture(t, mem)
	f.run(t)
	f.transcribe(t, `[]`)

	up := f.down()
	_ = f.im.RunOnce(context.Background())
	if got := f.imports(t)[0]; got.State != store.ImportTranscribing {
		t.Fatalf("offline, with no lines: %+v", got)
	}
	up()
	f.run(t)
	if got := f.imports(t)[0]; got.State != store.ImportFailed || !strings.Contains(got.Error, "no speech") {
		t.Fatalf("the import: %+v", got)
	}
	if !mem.has("/failed/Talks/hum.mp4") {
		t.Fatalf("not moved to failed: %v", mem.files)
	}
}

// measure does the transcriber's measuring: the recording imported from a
// path runs this long.
func (f *fixture) measure(t *testing.T, from string, seconds float64) {
	t.Helper()
	if _, err := f.pool.Exec(context.Background(),
		`update clip_sources set duration_seconds = $2 where imported_from = $1`, from, seconds); err != nil {
		t.Fatal(err)
	}
}

// song is the one clip a song became.
type song struct {
	title, timestamp     string
	start, end, duration float64
	captions             []store.CaptionLine
}

func (f *fixture) songs(t *testing.T, series string) []song {
	t.Helper()
	rows, err := f.pool.Query(context.Background(), `select c.title, c.timestamp_label, c.start_seconds,
		c.end_seconds, c.duration_seconds, c.captions from clips c join playlists p on p.id = c.playlist_id
		where p.title = $1 order by c.start_seconds`, series)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var out []song
	for rows.Next() {
		var s song
		if err := rows.Scan(&s.title, &s.timestamp, &s.start, &s.end, &s.duration, &s.captions); err != nil {
			t.Fatal(err)
		}
		out = append(out, s)
	}
	return out
}

func TestASongInTheMusicFolderIsPublishedWhole(t *testing.T) {
	mem := newMem(map[string]string{
		"/inbox/Music/Song_One.mp4":  "a song",
		"/inbox/Friends/Episode.mp4": "a talk",
	})
	f := newFixture(t, mem)
	f.run(t)
	f.measure(t, "/inbox/Music/Song_One.mp4", 200.25)
	f.transcribe(t, twoSentences)
	f.run(t)

	got := f.songs(t, "Music")
	if len(got) != 1 {
		t.Fatalf("%d clips of the song, want 1: %+v", len(got), got)
	}
	s := got[0]
	if s.title != "Song One" || s.start != 0 || s.end != 200.25 || s.duration != 200.25 || s.timestamp != "0:00–3:20" {
		t.Fatalf("the song: %+v", s)
	}
	if len(s.captions) != 2 || s.captions[0].Text != "Hello everyone." || s.captions[0].IPA != "/həˈloʊ ˈɛvriwʌn/" ||
		s.captions[1].Text != "Welcome to class." {
		t.Fatalf("the lyrics: %+v", s.captions)
	}
	// Any other folder is still cut a line at a time.
	if n := len(f.songs(t, "Friends")); n != 2 {
		t.Fatalf("%d clips of the talk, want 2", n)
	}
	var published bool
	if err := f.pool.QueryRow(context.Background(), `select published from clip_sources
		where imported_from = '/inbox/Music/Song_One.mp4'`).Scan(&published); err != nil || !published {
		t.Fatalf("the song is not published: %v", err)
	}
	for _, imp := range f.imports(t) {
		if imp.Series == "Music" && (imp.State != store.ImportCutting || imp.Clips != 1) {
			t.Fatalf("the song's import: %+v", imp)
		}
	}

	f.cut(t)
	f.run(t)
	if !mem.has("/done/Music/Song_One.mp4") {
		t.Fatalf("not moved to done: %v", mem.files)
	}
}

func TestAnInstrumentalIsStillOneClip(t *testing.T) {
	mem := newMem(map[string]string{"/inbox/music/Theme.mp4": "no words"})
	f := newFixture(t, mem)
	f.run(t)
	f.measure(t, "/inbox/music/Theme.mp4", 95)
	f.transcribe(t, `[]`)
	f.run(t)

	got := f.songs(t, "music")
	if len(got) != 1 || got[0].start != 0 || got[0].end != 95 || len(got[0].captions) != 0 || got[0].title != "Theme" {
		t.Fatalf("the instrumental: %+v", got)
	}
	if imp := f.imports(t)[0]; imp.State != store.ImportCutting || imp.Clips != 1 {
		t.Fatalf("the import: %+v", imp)
	}
}

func TestASongLongerThanAClipGoesToFailed(t *testing.T) {
	mem := newMem(map[string]string{"/inbox/music/Long.mp4": "an opera"})
	f := newFixture(t, mem)
	f.run(t)
	f.measure(t, "/inbox/music/Long.mp4", store.MaxClipSeconds+40)
	f.transcribe(t, twoSentences)
	f.run(t)

	if !mem.has("/failed/music/Long.mp4") {
		t.Fatalf("not moved to failed: %v", mem.files)
	}
	if note := mem.read("/failed/music/Long.mp4.txt"); !strings.Contains(note, "longer than 6 minutes") {
		t.Fatalf("the note: %q", note)
	}
	if imp := f.imports(t)[0]; imp.State != store.ImportFailed || !strings.Contains(imp.Error, "longer than 6 minutes") {
		t.Fatalf("the import: %+v", imp)
	}
	if n := len(f.songs(t, "music")); n != 0 {
		t.Fatalf("%d clips of a song too long", n)
	}
}

func TestASongNeverMeasuredEndsWithItsLastWord(t *testing.T) {
	mem := newMem(map[string]string{"/inbox/MUSIC/Old.mp4": "transcribed before lengths were kept"})
	f := newFixture(t, mem)
	f.run(t)
	f.transcribe(t, twoSentences)
	f.run(t)

	got := f.songs(t, "MUSIC")
	// The last word ends at 3.6, and a line keeps its tail after it.
	if len(got) != 1 || got[0].start != 0 || got[0].end != 3.85 {
		t.Fatalf("the song: %+v", got)
	}
}

func TestAnInstrumentalNeverMeasuredGoesToFailed(t *testing.T) {
	mem := newMem(map[string]string{"/inbox/music/Hum.mp4": "no words, no length"})
	f := newFixture(t, mem)
	f.run(t)
	f.transcribe(t, `[]`)
	f.run(t)
	if note := mem.read("/failed/music/Hum.mp4.txt"); !strings.Contains(note, "length of the video is not known") {
		t.Fatalf("the note: %q (%v)", note, mem.files)
	}
}

func TestIsMusic(t *testing.T) {
	for series, want := range map[string]bool{
		"music": true, "Music": true, " MUSIC ": true, "Musicals": false, "Imported": false, "": false,
	} {
		if got := IsMusic(series); got != want {
			t.Errorf("IsMusic(%q) = %v", series, got)
		}
	}
}

const hiScript = "# level: A1\n# situation: Chào cả lớp.\n# phrases: Hello everyone · Welcome to class\n" +
	"Jake: Hello everyone. | Chào mọi người.\nLinh: Welcome to class. | Chào mừng đến lớp học.\n"

func TestAVideoWithItsScriptBecomesAVideoDialogue(t *testing.T) {
	mem := newMem(map[string]string{
		"/inbox/Giao tiếp - Lớp học/01 Chào.mp4": "a video",
		"/inbox/Giao tiếp - Lớp học/01 Chào.txt": hiScript,
	})
	f := newFixture(t, mem)
	ctx := context.Background()

	f.run(t)
	if !mem.has("/processing/Giao tiếp - Lớp học/01 Chào.txt") || mem.has("/inbox/Giao tiếp - Lớp học/01 Chào.txt") {
		t.Fatalf("the script did not go with its video: %v", mem.files)
	}
	if n := len(f.imports(t)); n != 1 {
		t.Fatalf("the script was taken as a video: %d imports", n)
	}
	var script string
	if err := f.pool.QueryRow(ctx, `select coalesce(script, '') from clip_sources`).Scan(&script); err != nil || !strings.Contains(script, "Welcome to class.") {
		t.Fatalf("the script was not kept: %q %v", script, err)
	}

	// The voice ran the two lines together: the script still makes two clips,
	// in its own spelling, each with its meaning.
	f.transcribe(t, `[
		{"start": 0.2, "end": 0.5, "text": "hello", "ipa": "həˈloʊ"},
		{"start": 0.6, "end": 1.0, "text": "everyone", "ipa": "ˈɛvriwʌn"},
		{"start": 1.1, "end": 1.4, "text": "welcome", "ipa": "ˈwɛlkəm"},
		{"start": 1.5, "end": 1.6, "text": "to", "ipa": "tu"},
		{"start": 1.7, "end": 2.1, "text": "class", "ipa": "klæs"}
	]`)
	f.run(t)

	// Clips of the dialogue, not of the library: no series, no episode.
	var clips, playlists, library int
	var published bool
	if err := f.pool.QueryRow(ctx, `select count(*)::int, count(playlist_id)::int,
		count(*) filter (where kind = 'library')::int from clips`).Scan(&clips, &playlists, &library); err != nil {
		t.Fatal(err)
	}
	if err := f.pool.QueryRow(ctx, `select published from clip_sources`).Scan(&published); err != nil {
		t.Fatal(err)
	}
	if clips != 2 || playlists != 0 || library != 0 || published {
		t.Fatalf("in the library: %d clips, %d in a series, %d library, episode published %v", clips, playlists, library, published)
	}
	if found, err := f.st.Search(ctx, "welcome"); err != nil || len(found.Clips) != 0 {
		t.Fatalf("a dialogue line turns up in search: %+v %v", found, err)
	}

	all, err := f.st.AllDialogues(ctx)
	if err != nil || len(all) != 1 {
		t.Fatalf("dialogues: %d %v", len(all), err)
	}
	d := all[0]
	if d.Published || d.Title != "Chào" || d.Topic != "Lớp học" || d.Level != "A1" || d.Situation != "Chào cả lớp." ||
		d.Slug != "chao" || d.Position != 1 || len(d.Phrases) != 2 || d.Phrases[1].Phrase != "Welcome to class" {
		t.Fatalf("the dialogue: %+v", d)
	}
	if len(d.Lines) != 2 || d.Lines[0].Speaker != "A" || d.Lines[0].Name != "Jake" || d.Lines[1].Speaker != "B" ||
		d.Lines[1].Name != "Linh" || d.Lines[1].Text != "Welcome to class." || d.Lines[1].Vi != "Chào mừng đến lớp học." ||
		d.Lines[0].ClipID == nil || d.Lines[1].ClipID == nil {
		t.Fatalf("its lines: %+v", d.Lines)
	}
	var caption string
	if err := f.pool.QueryRow(ctx, `select captions->0->>'vi' from clips where id = $1`, *d.Lines[1].ClipID).Scan(&caption); err != nil || caption != "Chào mừng đến lớp học." {
		t.Fatalf("the line's clip: %q %v", caption, err)
	}

	// Published in Hội thoại once every line can be played.
	f.cut(t)
	f.run(t)
	if !mem.has("/done/Giao tiếp - Lớp học/01 Chào.mp4") || !mem.has("/done/Giao tiếp - Lớp học/01 Chào.txt") {
		t.Fatalf("not both moved to done: %v", mem.files)
	}
	if all, _ = f.st.AllDialogues(ctx); !all[0].Published {
		t.Fatal("the dialogue was not published once cut")
	}
}

func TestAScriptWithOnePersonTalkingIsNoDialogue(t *testing.T) {
	mem := newMem(map[string]string{
		"/inbox/Talks/solo.mp4": "a video",
		"/inbox/Talks/solo.txt": "Jake: Hello everyone.\nJake: Welcome to class.\n",
	})
	f := newFixture(t, mem)
	f.run(t)
	f.transcribe(t, twoSentences)
	f.run(t)
	if !mem.has("/failed/Talks/solo.mp4") {
		t.Fatalf("not moved to failed: %v", mem.files)
	}
	if note := mem.read("/failed/Talks/solo.mp4.txt"); !strings.Contains(note, "does not make a dialogue") || !strings.Contains(note, "A and B") {
		t.Fatalf("the note: %s", note)
	}
	var clips int
	if err := f.pool.QueryRow(context.Background(), `select count(*)::int from clips`).Scan(&clips); err != nil || clips != 0 {
		t.Fatalf("%d clips left behind", clips)
	}
}

func TestAVideoThatDriftsFromItsScriptGoesToFailedSayingWhichLine(t *testing.T) {
	mem := newMem(map[string]string{
		"/inbox/Giao tiếp/02 Lệch.mp4": "a video",
		"/inbox/Giao tiếp/02 Lệch.txt": hiScript,
	})
	f := newFixture(t, mem)
	f.run(t)
	f.transcribe(t, `[
		{"start": 0.2, "end": 0.5, "text": "Hello", "ipa": ""},
		{"start": 0.6, "end": 1.0, "text": "everyone.", "ipa": ""},
		{"start": 1.5, "end": 1.8, "text": "Goodbye", "ipa": ""},
		{"start": 1.9, "end": 2.3, "text": "now.", "ipa": ""}
	]`)
	f.run(t)
	if !mem.has("/failed/Giao tiếp/02 Lệch.mp4") || !mem.has("/failed/Giao tiếp/02 Lệch.txt") {
		t.Fatalf("not moved to failed: %v", mem.files)
	}
	note := mem.read("/failed/Giao tiếp/02 Lệch.mp4.txt")
	if !strings.Contains(note, "does not follow its script") || !strings.Contains(note, `line 2 heard 0%: "Welcome to class."`) {
		t.Fatalf("the note: %s", note)
	}
	var clips, dialogues int
	if err := f.pool.QueryRow(context.Background(), `select (select count(*)::int from clips), (select count(*)::int from dialogues where source_id is not null)`).Scan(&clips, &dialogues); err != nil || clips != 0 || dialogues != 0 {
		t.Fatalf("%d clips, %d dialogues made from a drifting video", clips, dialogues)
	}
}

func TestAScriptTooLongStopsTheImport(t *testing.T) {
	mem := newMem(map[string]string{
		"/inbox/Talks/long.mp4": "a video",
		"/inbox/Talks/long.txt": strings.Repeat("Hello there. | Xin chào.\n", 1500),
	})
	f := newFixture(t, mem)
	f.run(t)
	if got := f.imports(t); len(got) != 1 || got[0].State != store.ImportFailed || !strings.Contains(got[0].Error, "longer than 20 KB") {
		t.Fatalf("imports: %+v", got)
	}
}

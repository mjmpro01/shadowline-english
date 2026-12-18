// Package importer makes clips of videos nobody uploads by hand: it watches an
// inbox on a file server (SFTP or FTPS, set up in the console), takes each
// video dropped there, has it transcribed like any upload, cuts it into a
// line per clip from its transcript, and publishes them.
//
// On the server, a file goes through three folders:
//
//	inbox/<series>/<episode>.mp4       dropped here; a file straight in the inbox
//	                                   goes to the default series
//	processing/<series>/<episode>.mp4  taken, while it is transcribed and cut
//	done/<series>/<episode>.mp4        published
//	failed/<series>/<episode>.mp4      gave up, with <episode>.mp4.txt saying why
//
// so whoever drops files can see what became of them without the console.
//
// Songs are the exception to a clip per line: a video in the inbox's music
// folder (MusicFolder, in any case: inbox/music/<song>.mp4) becomes one clip of
// the whole video, its lyrics the captions line by line, to be sung through
// karaoke-style. A song longer than a clip can be goes to failed.
package importer

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"path"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"

	"github.com/shadowline/server/internal/autocut"
	"github.com/shadowline/server/internal/remote"
	"github.com/shadowline/server/internal/secretbox"
	"github.com/shadowline/server/internal/storage"
	"github.com/shadowline/server/internal/store"
)

// Service is the name the importer beats under, for the console's System page.
const Service = "importer"

// MaxBytes is the largest file taken: an upload's limit in the console.
const MaxBytes = 2 << 30

// SecretPurpose is what the file server's password is sealed for.
const SecretPurpose = "remote-import"

// MusicFolder is the series folder in the inbox whose videos are songs: each
// published whole as one clip rather than cut a line at a time. Matched in any
// case, so inbox/Music works as well as inbox/music; the series is the folder's
// name as it is written.
const MusicFolder = "music"

// IsMusic is whether a series is the music folder's, whose videos are songs.
func IsMusic(series string) bool {
	return strings.EqualFold(strings.TrimSpace(series), MusicFolder)
}

// ErrNotSetUp is an importer with no file server to read from yet.
var ErrNotSetUp = errors.New("no file server is set up for importing yet")

// Importer takes videos from the file server's inbox and makes clips of them.
type Importer struct {
	Store   *store.Store
	Storage storage.Storage
	Box     *secretbox.Box
	Log     *slog.Logger
	// Dial connects to the file server: remote.Dial, or a stand-in in tests.
	Dial func(context.Context, remote.Config) (remote.Remote, error)
	// Settle is how long a file's size has to stay the same before it is
	// taken, so one still being uploaded is left alone.
	Settle time.Duration
	// Sleep waits; replaced in tests so a settle costs nothing.
	Sleep func(context.Context, time.Duration)
}

// RemoteConfig is how to reach the file server from its settings, with the
// secret opened.
func RemoteConfig(s store.ImportSettings, box *secretbox.Box) (remote.Config, error) {
	c := remote.Config{
		Protocol: s.Protocol, Host: s.Host, Port: s.Port, Username: s.Username,
		TLSMode: s.TLSMode, TLSSkipVerify: s.TLSSkipVerify, HostKey: s.HostKey,
	}
	if len(s.Secret) > 0 {
		secret, err := box.Open(s.Secret)
		if err != nil {
			return c, err
		}
		if s.SecretKind == "key" {
			c.PrivateKey = secret
		} else {
			c.Password = secret
		}
	}
	return c, nil
}

// RunOnce is one pass: carry on with what was taken before, then take what is
// new in the inbox.
func (im *Importer) RunOnce(ctx context.Context) error {
	settings, err := im.Store.ImportSettings(ctx)
	if err != nil {
		return err
	}
	if settings == nil {
		return ErrNotSetUp
	}
	// Cutting needs only the database, so it happens before the file server is
	// reached: a server that is down holds back no clips of what is already in.
	offline := &pass{im: im, s: *settings}
	if err := offline.cutTranscribed(ctx); err != nil {
		return err
	}

	config, err := RemoteConfig(*settings, im.Box)
	if err != nil {
		return err
	}
	r, err := im.Dial(ctx, config)
	if err != nil {
		return fmt.Errorf("connect to %s: %w", settings.Host, err)
	}
	defer r.Close()

	pass := &pass{im: im, r: r, s: *settings}
	if err := pass.carryOn(ctx); err != nil {
		return err
	}
	return pass.takeNew(ctx)
}

// pass is one connection's worth of work. r is nil in the part of a pass that
// runs before connecting, which does nothing that needs the file server.
type pass struct {
	im *Importer
	r  remote.Remote
	s  store.ImportSettings
}

// cutTranscribed makes the clips of every import whose words are in.
func (p *pass) cutTranscribed(ctx context.Context) error {
	working, err := p.im.Store.RemoteImportsWorking(ctx)
	if err != nil {
		return err
	}
	for _, imp := range working {
		if err := ctx.Err(); err != nil {
			return err
		}
		if imp.State == store.ImportTranscribing {
			p.cutWhenTranscribed(ctx, imp)
		}
	}
	return nil
}

// carryOn moves every import still working one step on, where it can.
func (p *pass) carryOn(ctx context.Context) error {
	working, err := p.im.Store.RemoteImportsWorking(ctx)
	if err != nil {
		return err
	}
	for _, imp := range working {
		if err := ctx.Err(); err != nil {
			return err
		}
		switch imp.State {
		case store.ImportDownloading:
			// A pass downloads what it takes before it ends, so a download
			// found here is one an importer died in the middle of: again.
			p.download(ctx, imp)
		case store.ImportTranscribing:
			p.cutWhenTranscribed(ctx, imp)
		case store.ImportCutting:
			p.finishWhenCut(ctx, imp)
		}
	}
	return nil
}

// candidate is a file to take: where it is, and the series and episode its
// place makes it.
type candidate struct {
	path    string
	series  string
	episode string
	name    string
	size    int64
	// script is whether the video has its script beside it: the same name
	// ending in .txt.
	script bool
	// orphan is a file found in processing with no import working on it:
	// taken by an importer that stopped before it could record it.
	orphan bool
}

// takeNew takes what has settled in the inbox, and what was left in
// processing without an import.
func (p *pass) takeNew(ctx context.Context) error {
	found, err := p.list(p.s.Inbox)
	if err != nil {
		return fmt.Errorf("list the inbox %s: %w", p.s.Inbox, err)
	}
	if len(found) > 0 && p.im.Settle > 0 {
		p.im.Sleep(ctx, p.im.Settle)
		again, err := p.list(p.s.Inbox)
		if err != nil {
			return fmt.Errorf("list the inbox %s: %w", p.s.Inbox, err)
		}
		was := map[string]int64{}
		for _, c := range found {
			was[c.path] = c.size
		}
		found = found[:0]
		for _, c := range again {
			// Taken only once it has stopped growing.
			if size, ok := was[c.path]; ok && size == c.size {
				found = append(found, c)
			}
		}
	}

	left, err := p.list(p.s.Processing)
	if err == nil {
		for _, c := range left {
			working, err := p.im.Store.ImportingAt(ctx, c.path)
			if err != nil {
				return err
			}
			if !working {
				c.orphan = true
				found = append(found, c)
			}
		}
	}

	for _, c := range found {
		if err := ctx.Err(); err != nil {
			return err
		}
		p.take(ctx, c)
	}
	return nil
}

// list is the videos in a folder and the folders one level down, each with
// the series its place makes it.
func (p *pass) list(root string) ([]candidate, error) {
	entries, err := p.r.List(root)
	if err != nil {
		return nil, err
	}
	var out []candidate
	add := func(e remote.Entry, series string, folder []remote.Entry) {
		if e.Dir || strings.HasPrefix(e.Name, ".") || !IsVideo(e.Name) {
			return
		}
		script := false
		for _, f := range folder {
			if !f.Dir && f.Name == ScriptName(e.Name) {
				script = true
			}
		}
		out = append(out, candidate{path: e.Path, series: series, episode: EpisodeTitle(e.Name), name: e.Name, size: e.Size, script: script})
	}
	for _, e := range entries {
		if !e.Dir {
			add(e, p.s.DefaultSeries, entries)
			continue
		}
		if strings.HasPrefix(e.Name, ".") {
			continue
		}
		inner, err := p.r.List(e.Path)
		if err != nil {
			p.im.Log.Warn("cannot list a series folder", "folder", e.Path, "error", err)
			continue
		}
		for _, f := range inner {
			add(f, e.Name, inner)
		}
	}
	return out, nil
}

// take moves a file to processing, records it, and downloads it.
func (p *pass) take(ctx context.Context, c candidate) {
	working := remote.Join(p.s.Processing, c.series, c.name)
	imp := store.RemoteImport{RemotePath: c.path, ProcessingPath: working, Series: c.series, Episode: c.episode, Bytes: c.size}
	if c.orphan {
		imp.RemotePath = remote.Join(p.s.Inbox, c.series, c.name)
	} else {
		if err := p.r.MkdirAll(remote.Join(p.s.Processing, c.series)); err != nil {
			p.im.Log.Warn("cannot make a processing folder", "series", c.series, "error", err)
			return
		}
		if err := p.r.Rename(c.path, working); err != nil {
			p.im.Log.Warn("cannot take a file from the inbox", "file", c.path, "error", err)
			return
		}
		if c.script {
			// Its script goes with it; without it the video is cut from its
			// transcript, which is still a cut.
			if err := p.r.Rename(ScriptName(c.path), ScriptName(working)); err != nil {
				p.im.Log.Warn("cannot take a script from the inbox", "file", ScriptName(c.path), "error", err)
			}
		}
	}
	recorded, err := p.im.Store.StartRemoteImport(ctx, imp)
	if err != nil {
		p.im.Log.Warn("cannot record an import", "file", working, "error", err)
		return
	}
	p.im.Log.Info("importing", "file", imp.RemotePath, "series", imp.Series, "episode", imp.Episode)
	if c.size > MaxBytes {
		p.fail(ctx, recorded, fmt.Sprintf("the file is %d MB, more than the %d MB a recording can be", c.size>>20, MaxBytes>>20))
		return
	}
	p.download(ctx, recorded)
}

// download copies the file into storage as an upload of its own, which queues
// it to be transcribed like any other.
func (p *pass) download(ctx context.Context, imp store.RemoteImport) {
	name := path.Base(imp.ProcessingPath)
	contentType := ContentType(name)
	source, err := p.im.Store.CreateUpload(ctx, name, contentType, strings.HasPrefix(contentType, "video/"), imp.Bytes, 0, uuid.Nil)
	if err != nil {
		p.fail(ctx, imp, "could not record the recording: "+err.Error())
		return
	}
	failUpload := func(reason string) {
		_ = p.im.Store.UploadFailedWith(context.WithoutCancel(ctx), source.ID, reason)
		p.fail(ctx, imp, reason)
	}
	file, err := p.r.Open(imp.ProcessingPath)
	if err != nil {
		failUpload("could not read the file on the server: " + err.Error())
		return
	}
	key := "source/" + uuid.NewString() + strings.ToLower(path.Ext(name))
	err = p.im.Storage.Put(ctx, storage.Clips, key, file, imp.Bytes, contentType)
	closeErr := file.Close()
	if err == nil {
		err = closeErr
	}
	if err != nil {
		failUpload("could not download the file: " + err.Error())
		return
	}
	if err := p.im.Store.MarkImported(ctx, source.ID, imp.RemotePath, imp.Episode); err != nil {
		failUpload(err.Error())
		return
	}
	if script, found, err := p.readScript(imp.ProcessingPath); err != nil {
		failUpload(err.Error())
		return
	} else if found {
		if err := p.im.Store.SetUploadScript(ctx, source.ID, script); err != nil {
			failUpload("could not keep its script: " + err.Error())
			return
		}
	}
	if err := p.im.Store.UploadStored(ctx, source.ID, key); err != nil {
		failUpload(err.Error())
		return
	}
	if err := p.im.Store.MoveRemoteImport(ctx, imp.ID, store.ImportTranscribing, &source.ID, 0, ""); err != nil {
		p.im.Log.Warn("cannot record a download", "file", imp.ProcessingPath, "error", err)
	}
}

// cutWhenTranscribed makes the clips once the words are in, or gives up when
// the transcriber did. Giving up moves the file, so before the file server is
// reached (p.r nil) it is left for the pass that has.
func (p *pass) cutWhenTranscribed(ctx context.Context, imp store.RemoteImport) {
	giveUp := func(reason string) {
		if p.r != nil {
			p.fail(ctx, imp, reason)
		}
	}
	if imp.SourceID == nil {
		giveUp("the recording was deleted before it was cut")
		return
	}
	upload, err := p.im.Store.UploadByID(ctx, *imp.SourceID)
	if errors.Is(err, store.ErrNotFound) {
		giveUp("the recording was deleted before it was cut")
		return
	}
	if err != nil {
		p.im.Log.Warn("cannot read an imported recording", "file", imp.ProcessingPath, "error", err)
		return
	}
	switch upload.Transcript {
	case "pending":
		return
	case "failed":
		reason := "the recording could not be transcribed"
		if upload.TranscribeError != "" {
			reason += ": " + upload.TranscribeError
		}
		giveUp(reason)
		return
	}
	// Clips already there were made by a pass that stopped before it could
	// say so: they are not made twice.
	if upload.Clips > 0 {
		_ = p.im.Store.MoveRemoteImport(ctx, imp.ID, store.ImportCutting, nil, upload.Clips, "")
		return
	}
	claimed, err := p.im.Store.ClaimImportForCutting(ctx, imp.ID)
	if err != nil || !claimed {
		// Cut from the console in the meantime, or not reachable: either
		// way, not this pass's to cut.
		return
	}
	made, err := Publish(ctx, p.im.Store, *imp.SourceID, imp.Series, path.Base(imp.ProcessingPath), imp.Episode)
	switch {
	case errors.Is(err, ErrNoSpeech), errors.Is(err, ErrTooLong), errors.Is(err, ErrNoLength),
		errors.Is(err, ErrScriptDrift), errors.Is(err, ErrBadScript):
		// Nothing was made, and cutting again will not change that: the file
		// goes to failed saying why, once the file server is reached.
		_ = p.im.Store.ReleaseImportClaim(ctx, imp.ID)
		giveUp(err.Error())
		return
	case err != nil:
		reason := fmt.Sprintf("could not publish its clips: %v", err)
		if p.r != nil {
			p.fail(ctx, imp, reason)
		} else if err := p.im.Store.MoveRemoteImport(ctx, imp.ID, store.ImportFailed, nil, made, reason); err != nil {
			p.im.Log.Warn("cannot record an import failed", "file", imp.ProcessingPath, "error", err)
		}
		return
	}
	p.im.Log.Info("published", "file", imp.RemotePath, "clips", made)
	if err := p.im.Store.MoveRemoteImport(ctx, imp.ID, store.ImportCutting, nil, made, ""); err != nil {
		p.im.Log.Warn("cannot record the clips", "file", imp.ProcessingPath, "error", err)
	}
}

// ErrNoSpeech is a recording whose transcript has no line to make a clip of.
var ErrNoSpeech = errors.New("no speech was found in the recording")

// ErrScriptDrift is a recording made from a script that does not say what the
// script does closely enough to be cut by it: a generated voice that dropped
// or changed words. Its note says which lines, so the video can be made again.
var ErrScriptDrift = errors.New("the recording does not follow its script")

// ErrTooLong is a song longer than a clip can be, so it cannot be published
// whole.
var ErrTooLong = fmt.Errorf("the video is longer than %d minutes, the longest a clip can be", store.MaxClipSeconds/60)

// ErrNoLength is a song whose length is not known: neither measured when it
// was transcribed nor given away by its words.
var ErrNoLength = errors.New("the length of the video is not known")

// Publish cuts a transcribed recording into a clip per line and publishes them
// in a series, created if there is none by that name: the importer's own cut,
// and the console's "Cut automatically". A song — a recording in the music
// folder's series — is published whole instead, as one clip. It says how many
// it made, which is some even when it fails part of the way.
func Publish(ctx context.Context, st *store.Store, source uuid.UUID, series, sourceName, episode string) (int, error) {
	transcript, err := st.TranscriptBySource(ctx, source)
	if err != nil {
		return 0, fmt.Errorf("read the transcript: %w", err)
	}
	if IsMusic(series) {
		return publishWhole(ctx, st, source, series, sourceName, episode, transcript.Words)
	}
	upload, err := st.UploadByID(ctx, source)
	if err != nil {
		return 0, fmt.Errorf("read the recording: %w", err)
	}
	if script := autocut.ParseScript(upload.Script); len(script) > 0 {
		// Made from a script: a video dialogue, a clip a line of it in its
		// own words, but only when the recording says them.
		placed, match := autocut.FromScript(script, transcript.Words, upload.Seconds)
		if !match.OK() {
			return 0, fmt.Errorf("%w: %s", ErrScriptDrift, match.Drift())
		}
		return publishDialogue(ctx, st, source, series, sourceName, episode, upload.Script, placed)
	}
	lines := autocut.Lines(transcript.Words, 0)
	if len(lines) == 0 {
		return 0, ErrNoSpeech
	}
	next, err := st.NextClipNumber(ctx, series)
	if err != nil {
		return 0, fmt.Errorf("number the clips: %w", err)
	}
	made := 0
	for i, line := range lines {
		_, err := st.CreateClip(ctx, store.NewClip{
			Title:           fmt.Sprintf("Clip %d", next+i),
			Source:          sourceName,
			Playlist:        series,
			TimestampLabel:  Timestamp(line.Start, line.End),
			DurationSeconds: line.Duration(),
			Captions:        []store.CaptionLine{{Text: line.Text, IPA: line.IPA, Vi: line.Vi}},
			SourceID:        &source,
			StartSeconds:    line.Start,
			EndSeconds:      line.End,
		}, uuid.Nil)
		if err != nil {
			return made, fmt.Errorf("clip %d of %d: %w", i+1, len(lines), err)
		}
		made++
	}
	return made, nil
}

// ErrBadScript is a script that cuts but does not make a dialogue: one person
// talking, or more lines than a dialogue holds. The note says which.
var ErrBadScript = errors.New("the script does not make a dialogue")

// publishDialogue makes a video dialogue of a recording cut by its script: a
// clip a line, kept out of the library, and the dialogue in Hội thoại that
// plays them, unpublished until the clips are cut. The first person to speak
// is side A and everyone else side B, each line keeping the speaker's name.
func publishDialogue(ctx context.Context, st *store.Store, source uuid.UUID, series, sourceName, episode, script string, lines []autocut.Line) (int, error) {
	meta := autocut.ParseScriptMeta(script)
	title, position := dialogueTitle(episode)
	if title == "" {
		title = EpisodeTitle(sourceName)
	}
	in := store.DialogueInput{
		Title:     title,
		Situation: meta.Situation,
		Topic:     DialogueTopic(series),
		Level:     meta.Level,
		Position:  position,
	}
	for _, p := range meta.Phrases {
		in.Phrases = append(in.Phrases, store.DialoguePhrase{Phrase: p})
	}
	first := ""
	for _, line := range lines {
		if first == "" {
			first = line.Speaker
		}
		side := "B"
		if line.Speaker == first {
			side = "A"
		}
		in.Lines = append(in.Lines, store.DialogueLine{Speaker: side, Name: line.Speaker, Text: line.Text, Vi: line.Vi})
	}
	// Checked before any clip is made, so a script that is no dialogue leaves
	// nothing behind.
	check := in
	check.Lines = append([]store.DialogueLine(nil), in.Lines...)
	if err := check.Clean(); err != nil {
		return 0, fmt.Errorf("%w: %v", ErrBadScript, err)
	}
	made := 0
	for i, line := range lines {
		clip, err := st.CreateClip(ctx, store.NewClip{
			Title:           line.Text,
			Source:          sourceName,
			TimestampLabel:  Timestamp(line.Start, line.End),
			DurationSeconds: line.Duration(),
			Captions:        []store.CaptionLine{{Text: line.Text, IPA: line.IPA, Vi: line.Vi}},
			SourceID:        &source,
			StartSeconds:    line.Start,
			EndSeconds:      line.End,
			Kind:            "dialogue",
		}, uuid.Nil)
		if err != nil {
			return made, fmt.Errorf("line %d of %d: %w", i+1, len(lines), err)
		}
		id := clip.ID
		in.Lines[i].ClipID = &id
		made++
	}
	if _, err := st.UpsertSourceDialogue(ctx, source, in); err != nil {
		return made, fmt.Errorf("the dialogue: %w", err)
	}
	return made, nil
}

// DialogueTopic is a series folder as a dialogue's topic: "Giao tiếp - Quán
// cà phê" is "Quán cà phê".
func DialogueTopic(series string) string {
	topic := strings.TrimSpace(series)
	for _, sep := range []string{" - ", " – ", ": "} {
		if _, after, ok := strings.Cut(topic, sep); ok {
			return strings.TrimSpace(after)
		}
	}
	return topic
}

// dialogueTitle is an episode as a dialogue's title and place in the list:
// "01 Gọi đồ uống" is "Gọi đồ uống", first.
func dialogueTitle(episode string) (string, int) {
	episode = strings.TrimSpace(episode)
	number, rest, ok := strings.Cut(episode, " ")
	if n, err := strconv.Atoi(number); ok && err == nil && strings.TrimSpace(rest) != "" {
		return strings.TrimSpace(rest), n
	}
	return episode, 0
}

// publishWhole publishes a song as one clip from its start to its end, as the
// studio's "Whole video as one clip" does, with its lyrics as the captions a
// line at a time. A song with no words, an instrumental, is still published,
// with no captions.
func publishWhole(ctx context.Context, st *store.Store, source uuid.UUID, series, sourceName, episode string, words []store.Word) (int, error) {
	upload, err := st.UploadByID(ctx, source)
	if err != nil {
		return 0, fmt.Errorf("read the recording: %w", err)
	}
	// The length is measured when the recording is transcribed; one
	// transcribed before that was measured ends with its last word.
	duration := upload.Seconds
	lines := autocut.Lines(words, duration)
	if duration <= 0 && len(lines) > 0 {
		duration = lines[len(lines)-1].End
	}
	switch {
	case duration <= 0:
		return 0, ErrNoLength
	case duration > store.MaxClipSeconds+0.1:
		return 0, ErrTooLong
	}
	captions := make([]store.CaptionLine, 0, len(lines))
	for _, line := range lines {
		captions = append(captions, store.CaptionLine{Text: line.Text, IPA: line.IPA})
	}
	title := strings.TrimSpace(episode)
	if title == "" {
		title = EpisodeTitle(sourceName)
	}
	if _, err := st.CreateClip(ctx, store.NewClip{
		Title:           title,
		Source:          sourceName,
		Playlist:        series,
		TimestampLabel:  Timestamp(0, duration),
		DurationSeconds: duration,
		Captions:        captions,
		SourceID:        &source,
		StartSeconds:    0,
		EndSeconds:      duration,
	}, uuid.Nil); err != nil {
		return 0, fmt.Errorf("the song: %w", err)
	}
	return 1, nil
}

// finishWhenCut moves the file to done once the cutter has made every clip's
// sound and picture.
func (p *pass) finishWhenCut(ctx context.Context, imp store.RemoteImport) {
	if imp.SourceID == nil {
		p.fail(ctx, imp, "the recording was deleted before it was cut")
		return
	}
	upload, err := p.im.Store.UploadByID(ctx, *imp.SourceID)
	if errors.Is(err, store.ErrNotFound) {
		p.fail(ctx, imp, "the recording was deleted before it was cut")
		return
	}
	if err != nil || upload.CutsLeft > 0 {
		return
	}
	if upload.CutsFailed > 0 {
		reason := fmt.Sprintf("%d of %d clips could not be cut", upload.CutsFailed, upload.Clips)
		if upload.CutError != "" {
			reason += ": " + upload.CutError
		}
		p.fail(ctx, imp, reason)
		return
	}
	// A video dialogue goes into Hội thoại now its every line can be played.
	if err := p.im.Store.PublishSourceDialogue(ctx, *imp.SourceID); err != nil {
		p.im.Log.Warn("cannot publish a video dialogue", "file", imp.ProcessingPath, "error", err)
		return
	}
	p.moveTo(ctx, imp, p.s.Done)
	if err := p.im.Store.MoveRemoteImport(ctx, imp.ID, store.ImportDone, nil, upload.Clips, ""); err != nil {
		p.im.Log.Warn("cannot record an import done", "file", imp.ProcessingPath, "error", err)
	}
	p.im.Log.Info("imported", "file", imp.RemotePath, "clips", upload.Clips)
}

// fail gives up on a file: it goes to the failed folder with a note saying
// why, and the import records the same.
func (p *pass) fail(ctx context.Context, imp store.RemoteImport, reason string) {
	p.im.Log.Warn("import failed", "file", imp.RemotePath, "reason", reason)
	if to := p.moveTo(ctx, imp, p.s.Failed); to != "" {
		note := fmt.Sprintf("%s\n\n%s\nImported from %s on %s\n", reason, path.Base(imp.ProcessingPath),
			imp.RemotePath, time.Now().UTC().Format(time.RFC3339))
		if err := p.r.Put(to+".txt", strings.NewReader(note)); err != nil {
			p.im.Log.Warn("cannot write why an import failed", "file", to, "error", err)
		}
	}
	if err := p.im.Store.MoveRemoteImport(context.WithoutCancel(ctx), imp.ID, store.ImportFailed, nil, 0, reason); err != nil {
		p.im.Log.Warn("cannot record an import failed", "file", imp.ProcessingPath, "error", err)
	}
}

// moveTo moves the file from processing into a folder's series folder, and
// says where it went; empty when it could not be moved.
func (p *pass) moveTo(ctx context.Context, imp store.RemoteImport, folder string) string {
	dir := remote.Join(folder, imp.Series)
	to := remote.Join(dir, path.Base(imp.ProcessingPath))
	if err := p.r.MkdirAll(dir); err != nil {
		p.im.Log.Warn("cannot make a folder", "folder", dir, "error", err)
		return ""
	}
	if err := p.r.Rename(imp.ProcessingPath, to); err != nil {
		p.im.Log.Warn("cannot move a file", "from", imp.ProcessingPath, "to", to, "error", err)
		return ""
	}
	// Its script, when it came with one, goes the same way; most videos have
	// none, so not finding one is no news.
	_ = p.r.Rename(ScriptName(imp.ProcessingPath), ScriptName(to))
	return to
}

// ScriptName is where a video's script sits beside it: the same name, ending
// in .txt instead.
func ScriptName(video string) string {
	return strings.TrimSuffix(video, path.Ext(video)) + ".txt"
}

// readScript reads the script beside a video in processing, if there is one.
// A script that is too long, or not text, is a reason to stop: cut from the
// transcript instead, its captions would not be the ones it was made for.
func (p *pass) readScript(video string) (string, bool, error) {
	file, err := p.r.Open(ScriptName(video))
	if err != nil {
		return "", false, nil
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, store.MaxScriptBytes+1))
	if err != nil {
		return "", false, fmt.Errorf("could not read its script: %w", err)
	}
	switch {
	case len(data) > store.MaxScriptBytes:
		return "", false, fmt.Errorf("its script %s is longer than %d KB", path.Base(ScriptName(video)), store.MaxScriptBytes>>10)
	case !utf8.Valid(data):
		return "", false, fmt.Errorf("its script %s is not UTF-8 text", path.Base(ScriptName(video)))
	}
	return string(data), true, nil
}

// Run imports every poll interval until the context ends, beating for the
// console as it goes. A pass that fails is logged and the next one tries
// again: a server down for an hour is not a reason to stop.
func (im *Importer) Run(ctx context.Context, beat func(busy bool)) {
	for {
		beat(true)
		wait := 5 * time.Minute
		if s, err := im.Store.ImportSettings(ctx); err == nil && s != nil {
			wait = time.Duration(s.PollSeconds) * time.Second
		}
		switch err := im.RunOnce(ctx); {
		case errors.Is(err, ErrNotSetUp):
			im.Log.Info("waiting for a file server to be set up in the console")
			wait = time.Minute
		case err != nil && ctx.Err() == nil:
			im.Log.Warn("import pass failed", "error", err)
		}
		beat(false)
		select {
		case <-ctx.Done():
			return
		case <-time.After(wait):
		}
	}
}

// IsVideo is whether a file is a recording the importer takes.
func IsVideo(name string) bool {
	return ContentType(name) != ""
}

// ContentType is a recording's type from its extension, or empty for
// anything else.
func ContentType(name string) string {
	switch strings.ToLower(path.Ext(name)) {
	case ".mp4", ".m4v":
		return "video/mp4"
	case ".mov":
		return "video/quicktime"
	case ".webm":
		return "video/webm"
	case ".mkv":
		return "video/x-matroska"
	case ".mp3":
		return "audio/mpeg"
	case ".m4a":
		return "audio/mp4"
	case ".wav":
		return "audio/wav"
	}
	return ""
}

// EpisodeTitle is a file's name as an episode's: no extension, and the
// underscores and dashes people use for spaces read as spaces.
func EpisodeTitle(name string) string {
	title := strings.TrimSuffix(name, path.Ext(name))
	title = strings.NewReplacer("_", " ", " - ", " – ").Replace(title)
	return strings.Join(strings.Fields(title), " ")
}

// Timestamp is where a clip runs, as the studio writes it: "1:05–1:12".
func Timestamp(start, end float64) string {
	clock := func(s float64) string {
		total := int(s)
		return fmt.Sprintf("%d:%02d", total/60, total%60)
	}
	return clock(start) + "–" + clock(end)
}

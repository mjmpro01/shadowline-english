package store

import (
	"context"
	"encoding/json"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

// MaxClipSeconds is the longest a clip can be, and mirrors MAX_CLIP_SECONDS in
// app/src/data/types.ts and in app-admin/src/data/types.ts. A clip is usually
// one line to shadow, but a karaoke video can be taken whole, a song sung
// through, and six minutes holds nearly any song. It lives here rather than in
// the API so the importer, which publishes songs whole, keeps to it too.
const MaxClipSeconds = 360

type CaptionLine struct {
	Text string `json:"text"`
	IPA  string `json:"ipa"`
	// Vi is the line's Vietnamese meaning, when the clip was cut from a script
	// that gave one.
	Vi string `json:"vi,omitempty"`
}

type Clip struct {
	ID              uuid.UUID     `json:"id"`
	Title           string        `json:"title"`
	Source          string        `json:"source"`
	Playlist        string        `json:"playlist"`
	Categories      []string      `json:"categories"`
	Featured        bool          `json:"featured"`
	TimestampLabel  string        `json:"timestamp"`
	DurationSeconds float64       `json:"durationSeconds"`
	Summary         string        `json:"summary"`
	Captions        []CaptionLine `json:"captions"`
	AudioKey        *string       `json:"-"`
	VideoKey        *string       `json:"-"`
	PosterKey       *string       `json:"-"`
	// PosterURL is signed by the API when it lists clips, rather than fetched
	// per card: a library of twenty clips is twenty cards, and twenty round
	// trips to learn where twenty thumbnails live is twenty too many.
	PosterURL string `json:"posterUrl"`
	// HasVideo is what the app needs: whether to ask for a picture at all. The
	// key itself stays server-side, like the audio key.
	HasVideo bool `json:"hasVideo"`
	// VideoPending is true while a cut of the original is still queued or
	// running. The app polls for the picture in that case, and plays audio
	// meanwhile — the same as HasVideo false, except it knows to keep asking.
	VideoPending bool `json:"videoPending"`
	// AudioPending is the same for the clip's sound, which is cut on the server
	// too now: none yet, and a cut still owed. Takes recorded meanwhile wait
	// for it to be scored rather than being kept unscored.
	AudioPending bool `json:"audioPending"`
	// HasAudio is whether the clip has its original sound: what a take is
	// scored against. Without it the practice screen says there is nothing to
	// compare with, and the console flags the clip.
	HasAudio bool `json:"hasAudio"`
	// Where in its source this clip was cut from, which the cutter needs long
	// after the browser that chose the boundaries has gone — and, since the
	// library became a tree, which episode the app goes back up to.
	SourceID *uuid.UUID `json:"episodeId"`
	// The series this clip belongs to. Null only for a clip published before
	// playlists were rows and never given a name.
	PlaylistID *uuid.UUID `json:"playlistId"`
	// StartSeconds is also how a playlist orders itself: clips published from
	// one recording are an episode, and an episode has an order that created_at
	// only happens to agree with.
	StartSeconds float64   `json:"startSeconds"`
	EndSeconds   float64   `json:"-"`
	CreatedAt    time.Time `json:"createdAt"`
	// Kind is "library" for a line of the library, "wordbank" for a word
	// bank example sentence read aloud by the worker.
	Kind string `json:"kind"`
}

// video_pending is derived: no picture yet, and a cut still owed. A job row
// not given up on is what "still owed" means — the cutter deletes the job when
// it succeeds, and marks it 'failed', keeping the reason, when it gives up.
//
// It used to ask the source whether it had a picture instead, which answers a
// different question: a cut that failed its last attempt left the job gone and
// the source unchanged, so the clip said "coming" for ever and the app polled
// it every three seconds for as long as anybody had the library open.
const clipColumns = `id, title, source, playlist, categories, featured, timestamp_label,
	duration_seconds, summary, captions, audio_key, video_key, poster_key,
	source_id, playlist_id, start_seconds, end_seconds, created_at,
	(video_key is null and exists (
		select 1 from cut_jobs j where j.clip_id = clips.id and j.state <> 'failed'
	) and exists (
		select 1 from clip_sources s where s.id = clips.source_id and s.has_video
	)),
	(audio_key is null and exists (
		select 1 from cut_jobs j where j.clip_id = clips.id and j.state <> 'failed'
	)), clips.kind`

func scanClip(row pgx.Row) (Clip, error) {
	var c Clip
	var captions []byte
	err := row.Scan(&c.ID, &c.Title, &c.Source, &c.Playlist, &c.Categories, &c.Featured,
		&c.TimestampLabel, &c.DurationSeconds, &c.Summary, &captions, &c.AudioKey, &c.VideoKey,
		&c.PosterKey, &c.SourceID, &c.PlaylistID, &c.StartSeconds, &c.EndSeconds, &c.CreatedAt,
		&c.VideoPending, &c.AudioPending, &c.Kind)
	if err != nil {
		return c, mapErr(err)
	}
	c.HasVideo = c.VideoKey != nil
	c.HasAudio = c.AudioKey != nil
	if err := json.Unmarshal(captions, &c.Captions); err != nil {
		return c, err
	}
	return c, nil
}

func (s *Store) ListClips(ctx context.Context) ([]Clip, error) {
	rows, err := s.pool.Query(ctx, `select `+clipColumns+` from clips where `+inLibrary+` order by created_at, title`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	clips := []Clip{}
	for rows.Next() {
		c, err := scanClip(rows)
		if err != nil {
			return nil, err
		}
		clips = append(clips, c)
	}
	return clips, rows.Err()
}

// ClipsByEpisode is one episode's clips, in the order they were spoken.
//
// By where they start in the recording rather than by when they were published:
// an admin who goes back and cuts three more lines out of the middle of an
// episode has published them last and they belong in the middle.
func (s *Store) ClipsByEpisode(ctx context.Context, episodeID uuid.UUID) ([]Clip, error) {
	rows, err := s.pool.Query(ctx, `select `+clipColumns+`
		from clips where source_id = $1 order by start_seconds, title`, episodeID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	clips := []Clip{}
	for rows.Next() {
		c, err := scanClip(rows)
		if err != nil {
			return nil, err
		}
		clips = append(clips, c)
	}
	return clips, rows.Err()
}

func (s *Store) ClipByID(ctx context.Context, id uuid.UUID) (Clip, error) {
	return scanClip(s.pool.QueryRow(ctx, `select `+clipColumns+` from clips where id = $1`, id))
}

// NewClip is what the studio publishes: everything but the id, which the server
// assigns so two admins cutting at once cannot collide.
type NewClip struct {
	Title           string        `json:"title"`
	Source          string        `json:"source"`
	Playlist        string        `json:"playlist"`
	Categories      []string      `json:"categories"`
	Featured        bool          `json:"featured"`
	TimestampLabel  string        `json:"timestamp"`
	DurationSeconds float64       `json:"durationSeconds"`
	Summary         string        `json:"summary"`
	Captions        []CaptionLine `json:"captions"`

	// SourceID names the upload this clip is cut from, when there is one. A
	// clip with a source is queued for cutting; one without is audio the
	// browser already sliced, which is every clip published before video.
	SourceID     *uuid.UUID `json:"sourceId"`
	StartSeconds float64    `json:"startSeconds"`
	EndSeconds   float64    `json:"endSeconds"`

	// Kind is "library" (the default, empty) or "dialogue": a line of a
	// video dialogue, played in Hội thoại and kept out of the library. Not
	// read from the studio's JSON.
	Kind string `json:"-"`
}

// CreateClip records a clip. createdBy may be uuid.Nil, which stores NULL: the
// seeder publishes the starter library before any admin has signed in.
func (s *Store) CreateClip(ctx context.Context, in NewClip, createdBy uuid.UUID) (Clip, error) {
	captions, err := json.Marshal(orEmpty(in.Captions))
	if err != nil {
		return Clip{}, err
	}
	var author *uuid.UUID
	if createdBy != uuid.Nil {
		author = &createdBy
	}
	// The clip and its cut job are written together, for the same reason a take
	// and its scoring job are: there must be no moment where a clip promises a
	// picture with nothing scheduled to produce one.
	kind := in.Kind
	if kind == "" {
		kind = "library"
	}
	var clip Clip
	err = s.inTx(ctx, func(tx pgx.Tx) error {
		// The studio still publishes a playlist by typing its name, so the row
		// behind that name is found or started here rather than on a second
		// screen an admin would have to visit first.
		var playlistID *uuid.UUID
		if strings.TrimSpace(in.Playlist) != "" {
			p, err := playlistFor(ctx, tx, in.Playlist)
			if err != nil {
				return err
			}
			playlistID = &p.ID
		}

		// Every clip hangs off an episode, whether or not there was ever a
		// recording to cut it out of.
		episodeID := in.SourceID
		if episodeID == nil && playlistID != nil {
			id, err := standaloneEpisode(ctx, tx, *playlistID)
			if err != nil {
				return err
			}
			episodeID = &id
		}

		clip, err = scanClip(tx.QueryRow(ctx, `
			insert into clips (title, source, playlist, categories, featured, timestamp_label,
			                   duration_seconds, summary, captions, created_by,
			                   source_id, playlist_id, start_seconds, end_seconds, kind)
			values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
			returning `+clipColumns,
			in.Title, in.Source, in.Playlist, orEmpty(in.Categories), in.Featured, in.TimestampLabel,
			in.DurationSeconds, in.Summary, captions, author,
			episodeID, playlistID, in.StartSeconds, in.EndSeconds, kind))
		if err != nil {
			return err
		}
		if in.SourceID == nil {
			return nil
		}
		if kind != "library" {
			// Not an episode of the library: only its cut is owed.
			queued, picture, err := s.EnqueueCut(ctx, tx, clip.ID)
			clip.VideoPending = queued && picture && clip.VideoKey == nil
			clip.AudioPending = queued && clip.AudioKey == nil
			return err
		}
		// Publishing a clip out of an upload is what turns that upload into an
		// episode the library shows. Until then it is a file an admin is still
		// working on, and a half-cut recording on the shelf is worse than none.
		if _, err := tx.Exec(ctx, `
			update clip_sources set
				playlist_id = coalesce(playlist_id, $2),
				title       = case when title = '' then name else title end,
				published   = true,
				published_at = coalesce(published_at, now())
			where id = $1`, *in.SourceID, playlistID); err != nil {
			return err
		}
		// The clip was read back before this job existed, so the column that
		// asks whether a cut is owed could not see it. Nobody should have to
		// list the library again to learn that the picture they just asked for
		// is coming.
		queued, picture, err := s.EnqueueCut(ctx, tx, clip.ID)
		clip.VideoPending = queued && picture && clip.VideoKey == nil
		clip.AudioPending = queued && clip.AudioKey == nil
		return err
	})
	return clip, err
}

// ClipPatch carries only the fields the studio's second tab can change. Nil
// means "leave alone", which is why every field is a pointer.
type ClipPatch struct {
	Title      *string        `json:"title"`
	Playlist   *string        `json:"playlist"`
	Categories *[]string      `json:"categories"`
	Featured   *bool          `json:"featured"`
	Summary    *string        `json:"summary"`
	Captions   *[]CaptionLine `json:"captions"`
}

func (s *Store) UpdateClip(ctx context.Context, id uuid.UUID, p ClipPatch) (Clip, error) {
	var captions any
	if p.Captions != nil {
		raw, err := json.Marshal(orEmpty(*p.Captions))
		if err != nil {
			return Clip{}, err
		}
		captions = raw
	}
	var categories any
	if p.Categories != nil {
		categories = orEmpty(*p.Categories)
	}
	var clip Clip
	err := s.inTx(ctx, func(tx pgx.Tx) error {
		// Moving a clip to a playlist by typing its name has to move the row it
		// points at too, or the library would list it under the old series and
		// the filter under the new one.
		var playlistID *uuid.UUID
		if p.Playlist != nil && strings.TrimSpace(*p.Playlist) != "" {
			found, err := playlistFor(ctx, tx, *p.Playlist)
			if err != nil {
				return err
			}
			playlistID = &found.ID
		}
		var err error
		clip, err = scanClip(tx.QueryRow(ctx, `
			update clips set
				title       = coalesce($2, title),
				playlist    = coalesce($3, playlist),
				playlist_id = coalesce($8, playlist_id),
				categories  = coalesce($4, categories),
				featured    = coalesce($5, featured),
				summary     = coalesce($6, summary),
				captions    = coalesce($7, captions)
			where id = $1
			returning `+clipColumns,
			id, p.Title, p.Playlist, categories, p.Featured, p.Summary, captions, playlistID))
		return err
	})
	return clip, err
}

func (s *Store) SetClipVideoKey(ctx context.Context, id uuid.UUID, key string) error {
	_, err := s.pool.Exec(ctx, `update clips set video_key = $2 where id = $1`, id, key)
	return err
}

func (s *Store) SetClipPosterKey(ctx context.Context, id uuid.UUID, key string) error {
	_, err := s.pool.Exec(ctx, `update clips set poster_key = $2 where id = $1`, id, key)
	return err
}

func (s *Store) SetClipAudioKey(ctx context.Context, id uuid.UUID, key string) error {
	tag, err := s.pool.Exec(ctx, `update clips set audio_key = $2 where id = $1`, id, key)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

// DeleteClip returns the audio keys that are now orphaned — the clip's own and
// every take recorded against it — so the caller can remove the objects. The
// rows go with the clip through `on delete cascade`.
// DeleteClip removes the row and reports every object that belonged to it: the
// clip's own audio and video, and the audio of every take recorded against it.
// Returning them rather than deleting them here keeps object storage out of the
// store, which is the one place that talks to Postgres and nothing else.
func (s *Store) DeleteClip(ctx context.Context, id uuid.UUID) (clipKeys []string, takeKeys []string, err error) {
	rows, err := s.pool.Query(ctx, `select audio_key from takes where clip_id = $1 and audio_key is not null`, id)
	if err != nil {
		return nil, nil, err
	}
	for rows.Next() {
		var k string
		if err := rows.Scan(&k); err != nil {
			rows.Close()
			return nil, nil, err
		}
		takeKeys = append(takeKeys, k)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, nil, err
	}

	var audioKey, videoKey, posterKey *string
	err = s.pool.QueryRow(ctx,
		`delete from clips where id = $1 returning audio_key, video_key, poster_key`, id).
		Scan(&audioKey, &videoKey, &posterKey)
	if err != nil {
		return nil, nil, mapErr(err)
	}
	for _, key := range []*string{audioKey, videoKey, posterKey} {
		if key != nil {
			clipKeys = append(clipKeys, *key)
		}
	}
	return clipKeys, takeKeys, nil
}

// orEmpty keeps null out of the database: a missing JSON array should be stored
// as `[]`, not as SQL null, so readers never have to check for both.
func orEmpty[T any](in []T) []T {
	if in == nil {
		return []T{}
	}
	return in
}

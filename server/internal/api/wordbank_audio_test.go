package api_test

import (
	"context"
	"net/http"
	"testing"
)

// The word bank's example sentences, read aloud by the worker and kept as
// clips: there to be heard, written down and shadowed, never in the library.

type dailyAudioJSON struct {
	Finished bool `json:"finished"`
	Words    []struct {
		Word    string  `json:"word"`
		Example string  `json:"example"`
		ClipID  *string `json:"clipId"`
	} `json:"words"`
}

// readAloud plants what the worker leaves behind for a word: a clip of its
// example sentence, and the row saying so. A wrong hash is a sentence edited
// since.
func readAloud(t *testing.T, h *harness, word, example string, current bool) string {
	t.Helper()
	ctx := context.Background()
	var clip string
	if err := h.pool.QueryRow(ctx, `
		insert into clips (title, captions, audio_key, duration_seconds, end_seconds, kind)
		values ($1, jsonb_build_array(jsonb_build_object('text', $1::text, 'ipa', '')),
		        'wordbank/' || $2 || '.mp3', 2, 2, 'wordbank')
		returning id`, example, word).Scan(&clip); err != nil {
		t.Fatal(err)
	}
	hash := "md5(example)"
	if !current {
		hash = "'stale'"
	}
	if _, err := h.pool.Exec(ctx, `
		insert into wordbank_audio (word, clip_id, example_hash, voice)
		select word, $2, `+hash+`, 'tone' from wordbank where word = $1`, word, clip); err != nil {
		t.Fatal(err)
	}
	return clip
}

func TestTheDaysWordsCarryTheClipThatReadsTheirExample(t *testing.T) {
	h := newHarness(t)
	learner := h.login("learner@example.com")
	expect[map[string]any](t, learner.json("PUT", "/api/daily-words/prefs", map[string]any{"perDay": 5, "level": "A1"}), http.StatusOK)
	day := expect[dailyAudioJSON](t, learner.do("GET", "/api/daily-words", "", nil), http.StatusOK)
	for _, w := range day.Words {
		if w.ClipID != nil {
			t.Fatalf("%s has audio before any was made", w.Word)
		}
	}

	clip := readAloud(t, h, day.Words[0].Word, day.Words[0].Example, true)
	readAloud(t, h, day.Words[1].Word, day.Words[1].Example, false)

	day = expect[dailyAudioJSON](t, learner.do("GET", "/api/daily-words", "", nil), http.StatusOK)
	if day.Words[0].ClipID == nil || *day.Words[0].ClipID != clip {
		t.Errorf("the first word's clip: %v, want %s", day.Words[0].ClipID, clip)
	}
	if day.Words[1].ClipID != nil {
		t.Error("audio of an edited sentence was offered")
	}

	// The practice screen fetches it by id, like any clip, and can tell what
	// it is.
	got := expect[[]struct {
		ID       string `json:"id"`
		Kind     string `json:"kind"`
		HasAudio bool   `json:"hasAudio"`
		Captions []struct {
			Text string `json:"text"`
		} `json:"captions"`
	}](t, learner.do("GET", "/api/clips?ids="+clip, "", nil), http.StatusOK)
	if len(got) != 1 || got[0].Kind != "wordbank" || !got[0].HasAudio || got[0].Captions[0].Text != day.Words[0].Example {
		t.Fatalf("by id: %+v", got)
	}

	// A take of it is a take like any other.
	take := record(t, learner, clip)
	if take.Status != "pending" {
		t.Errorf("take: %+v", take)
	}
}

func TestTheSentencesStayOutOfTheLibrary(t *testing.T) {
	h := newHarness(t)
	// Read aloud before anything is published, so it would be first in line.
	readAloud(t, h, "borrow", "Can I borrow your pen for a minute?", true)
	admin := h.login("admin@example.com")
	publishClips(t, admin, inPlaylist("Line one", "Friends"))

	learner := h.login("learner@example.com")
	next := expect[nextUpJSON](t, learner.do("GET", "/api/clips/next-up", "", nil), http.StatusOK)
	if next.Clip == nil || next.Clip.Title != "Line one" {
		t.Errorf("next up: %+v", next.Clip)
	}
	if sum := expect[summaryJSON](t, learner.do("GET", "/api/library/summary", "", nil), http.StatusOK); sum.Clips != 1 {
		t.Errorf("summary counts %d clips", sum.Clips)
	}
	if found := expect[searchJSON](t, learner.do("GET", "/api/library/search?q=borrow", "", nil), http.StatusOK); len(found.Clips) != 0 {
		t.Errorf("search found %+v", found.Clips)
	}
	if page := expect[studioPageJSON](t, admin.do("GET", "/api/admin/clips?q=pen", "", nil), http.StatusOK); page.Total != 0 {
		t.Errorf("the studio lists %d", page.Total)
	}
	if page := expect[studioPageJSON](t, admin.do("GET", "/api/admin/clips", "", nil), http.StatusOK); page.Total != 1 {
		t.Errorf("the studio counts %d", page.Total)
	}

	// Practised everything in the library: the one to go back to is still a
	// line of the library, not a sentence.
	for _, c := range expect[studioPageJSON](t, admin.do("GET", "/api/admin/clips", "", nil), http.StatusOK).Clips {
		h.scoreTake(t, c.ID, 40)
	}
	next = expect[nextUpJSON](t, learner.do("GET", "/api/clips/next-up", "", nil), http.StatusOK)
	if next.Clip == nil || next.Clip.Title != "Line one" {
		t.Errorf("next up after practising: %+v", next.Clip)
	}
}

func TestWritingTheSentencesDownCountsOnceADay(t *testing.T) {
	h := newHarness(t)
	learner := h.login("learner@example.com")
	expect[map[string]any](t, learner.json("PUT", "/api/daily-words/prefs", map[string]any{"perDay": 5, "level": "A1"}), http.StatusOK)
	day := expect[dailyAudioJSON](t, learner.do("GET", "/api/daily-words", "", nil), http.StatusOK)

	body := map[string]any{"right": 30, "total": 34}
	expectStatus(t, learner.json("POST", "/api/daily-words/dictation", body), http.StatusConflict)
	for _, bad := range []map[string]any{{"right": 5, "total": 4}, {"right": 0, "total": 0}, {"right": -1, "total": 3}} {
		expectStatus(t, learner.json("POST", "/api/daily-words/dictation", bad), http.StatusBadRequest)
	}

	results := []map[string]any{}
	for _, w := range day.Words {
		results = append(results, map[string]any{"word": w.Word, "right": true})
	}
	expect[map[string]any](t, learner.json("POST", "/api/daily-words/finish", map[string]any{"results": results}), http.StatusOK)

	type firstJSON struct {
		First bool `json:"first"`
	}
	if got := expect[firstJSON](t, learner.json("POST", "/api/daily-words/dictation", body), http.StatusOK); !got.First {
		t.Error("the first time is not first")
	}
	if got := expect[firstJSON](t, learner.json("POST", "/api/daily-words/dictation", body), http.StatusOK); got.First {
		t.Error("counted twice")
	}
	today := expect[struct {
		Points int `json:"points"`
	}](t, learner.do("GET", "/api/today", "", nil), http.StatusOK)
	if today.Points != 5+3 {
		t.Errorf("points %d, want the words' 5 and the dictation's 3", today.Points)
	}
	expectStatus(t, h.anonymous().json("POST", "/api/daily-words/dictation", body), http.StatusUnauthorized)
}

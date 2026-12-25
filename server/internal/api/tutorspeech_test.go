package api_test

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"

	"github.com/shadowline/server/internal/store"
	"github.com/shadowline/server/internal/tutor"
)

// speechProvider stands in for the cloud voice: it answers every request with
// a few bytes of "MP3" and keeps what it was asked.
type speechProvider struct {
	mu       sync.Mutex
	received []map[string]any
	auth     string
	fail     bool
}

func (p *speechProvider) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if r.URL.Path != "/v1/audio/speech" {
		http.NotFound(w, r)
		return
	}
	var body map[string]any
	_ = json.NewDecoder(r.Body).Decode(&body)
	p.received = append(p.received, body)
	p.auth = r.Header.Get("Authorization")
	if p.fail {
		http.Error(w, "overloaded", http.StatusServiceUnavailable)
		return
	}
	w.Header().Set("Content-Type", "audio/mpeg")
	_, _ = w.Write([]byte("ID3-fake-mp3"))
}

func (p *speechProvider) count() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	return len(p.received)
}

func withVoice(t *testing.T, h *harness, limit store.SpeechAllowance) *speechProvider {
	t.Helper()
	fake := &speechProvider{}
	server := httptest.NewServer(fake)
	t.Cleanup(server.Close)
	h.srv.Voice = &tutor.Voice{BaseURL: server.URL + "/v1", APIKey: "sk-voice", Model: "gpt-4o-mini-tts", Name: "coral", Instructions: "Be warm."}
	h.srv.VoiceLimit = limit
	return fake
}

func say(c *client, text string) *http.Response {
	return c.json("POST", "/api/tutor/speech", map[string]any{"text": text})
}

func TestWithoutAVoiceTheAppIsToldToUseTheBrowsers(t *testing.T) {
	h := newHarness(t)
	withTutor(t, h, 10)
	learner := h.login("learner@example.com")

	status := expect[struct{ Enabled, Voice bool }](t, learner.do("GET", "/api/tutor", "", nil), http.StatusOK)
	if !status.Enabled || status.Voice {
		t.Fatalf("status %+v, want a tutor without a voice", status)
	}
	expectCode(t, say(learner, "Hello there."), http.StatusServiceUnavailable, "tutor.voiceUnavailable")
}

func TestAnAnswerIsReadAloudByTheCloudVoice(t *testing.T) {
	h := newHarness(t)
	withTutor(t, h, 10)
	fake := withVoice(t, h, store.SpeechAllowance{})
	learner := h.login("learner@example.com")

	status := expect[struct{ Enabled, Voice bool }](t, learner.do("GET", "/api/tutor", "", nil), http.StatusOK)
	if !status.Voice {
		t.Fatal("the app was not told there is a voice")
	}

	res := say(learner, `  Bạn có thể nói "break the ice".  `)
	defer res.Body.Close()
	audio, _ := io.ReadAll(res.Body)
	if res.StatusCode != http.StatusOK {
		t.Fatalf("got %d: %s", res.StatusCode, audio)
	}
	if string(audio) != "ID3-fake-mp3" || res.Header.Get("Content-Type") != "audio/mpeg" {
		t.Fatalf("got %q as %q", audio, res.Header.Get("Content-Type"))
	}
	sent := fake.received[0]
	if sent["input"] != `Bạn có thể nói "break the ice".` || sent["model"] != "gpt-4o-mini-tts" ||
		sent["voice"] != "coral" || sent["instructions"] != "Be warm." || sent["response_format"] != "mp3" {
		t.Fatalf("the provider was sent %v", sent)
	}
	// The key is the server's, never the browser's.
	if fake.auth != "Bearer sk-voice" {
		t.Fatalf("the provider got %q", fake.auth)
	}
}

func TestNothingAndTooMuchAreNotRead(t *testing.T) {
	h := newHarness(t)
	fake := withVoice(t, h, store.SpeechAllowance{})
	learner := h.login("learner@example.com")

	expectCode(t, say(learner, "   "), http.StatusBadRequest, "tutor.empty")
	expectCode(t, say(learner, strings.Repeat("a", tutor.MaxSpeech+1)), http.StatusBadRequest, "tutor.tooLong")
	if fake.count() != 0 {
		t.Fatal("the provider was asked to read a refused piece")
	}
}

// The voice is paid by the character, so the allowances count characters —
// a learner's own, then everybody's.
func TestTheVoiceHasADailyAllowanceOfCharacters(t *testing.T) {
	h := newHarness(t)
	fake := withVoice(t, h, store.SpeechAllowance{Daily: 20, TotalDaily: 30})
	first := h.login("first@example.com")
	second := h.login("second@example.com")

	expectStatus(t, say(first, "Twelve chars"), http.StatusOK)
	// Twelve and twelve is over twenty.
	expectCode(t, say(first, "Twelve chars"), http.StatusTooManyRequests, "tutor.voiceDay")
	// Eight more fits.
	expectStatus(t, say(first, "Eight ch"), http.StatusOK)

	// Twenty are used of everybody's thirty: a second learner gets ten.
	expectStatus(t, say(second, "Ten chars!"), http.StatusOK)
	expectCode(t, say(second, "A"), http.StatusTooManyRequests, "tutor.voiceEveryone")
	if fake.count() != 3 {
		t.Fatalf("the provider read %d pieces, want 3", fake.count())
	}
}

// A piece the provider fails to read is not paid for out of the allowance.
func TestAFailedReadingIsGivenBack(t *testing.T) {
	h := newHarness(t)
	fake := withVoice(t, h, store.SpeechAllowance{Daily: 15})
	learner := h.login("learner@example.com")

	fake.fail = true
	expectCode(t, say(learner, "Fifteen chars!!"), http.StatusBadGateway, "tutor.voiceUnreachable")
	fake.fail = false
	expectStatus(t, say(learner, "Fifteen chars!!"), http.StatusOK)
}

// What the voice read shows beside the tokens on the console, by day.
func TestTheVoicesCharactersAreInTheUsage(t *testing.T) {
	h := newHarness(t)
	withTutor(t, h, 10)
	withVoice(t, h, store.SpeechAllowance{})
	learner := h.login("learner@example.com")
	expectStatus(t, say(learner, "Twelve chars"), http.StatusOK)
	expectStatus(t, say(learner, "Eight ch"), http.StatusOK)

	usage := expect[struct {
		Days []struct {
			Questions  int   `json:"questions"`
			VoiceChars int64 `json:"voiceChars"`
		} `json:"days"`
	}](t, h.login("admin@example.com").do("GET", "/api/admin/tutor/usage", "", nil), http.StatusOK)
	if len(usage.Days) != 1 || usage.Days[0].VoiceChars != 20 || usage.Days[0].Questions != 0 {
		t.Fatalf("usage %+v, want one day of 20 characters read", usage.Days)
	}
}

func TestTheVoiceNeedsASignedInLearner(t *testing.T) {
	h := newHarness(t)
	withVoice(t, h, store.SpeechAllowance{})
	expectStatus(t, say(h.anonymous(), "Hello."), http.StatusUnauthorized)
}

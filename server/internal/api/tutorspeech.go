package api

import (
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/shadowline/server/internal/auth"
	"github.com/shadowline/server/internal/store"
	"github.com/shadowline/server/internal/tutor"
)

// handleTutorSpeech reads a piece of the tutor's answer aloud with the cloud
// voice, and sends it back as MP3.
//
// The app sends an answer a sentence or two at a time as it streams, so the
// tutor starts talking after its first sentence. Every character is counted
// against the learner's and everybody's daily allowance before it is sent on,
// because the voice is paid by the character; a piece the voice fails to read
// is taken back off. When this says no — no voice set up, an allowance used
// up, the provider down — the app reads the answer with the browser's own
// voice instead, so a refusal costs the learner nothing but the nicer voice.
func (s *Server) handleTutorSpeech(w http.ResponseWriter, r *http.Request) {
	if s.Voice == nil {
		failCode(w, http.StatusServiceUnavailable, "tutor.voiceUnavailable", "the tutor has no voice on this server")
		return
	}
	u, _ := auth.UserFrom(r.Context())

	var body struct {
		Text string `json:"text"`
	}
	if err := decodeJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, err.Error())
		return
	}
	text := strings.TrimSpace(body.Text)
	chars := utf8.RuneCountInString(text)
	if chars == 0 {
		failCode(w, http.StatusBadRequest, "tutor.empty", "there is nothing to read")
		return
	}
	if chars > tutor.MaxSpeech {
		failCode(w, http.StatusBadRequest, "tutor.tooLong", fmt.Sprintf("a piece can be at most %d characters", tutor.MaxSpeech))
		return
	}

	id, refused, err := s.Store.SpeakTutor(r.Context(), u.ID, chars, s.Voice.Model, s.VoiceLimit)
	if err != nil {
		s.failErr(w, err, "count the voice")
		return
	}
	switch refused {
	case store.TutorAllowed:
	case store.TutorDayUsed:
		failCode(w, http.StatusTooManyRequests, "tutor.voiceDay", "the tutor's voice has read a lot for you today")
		return
	default:
		failCode(w, http.StatusTooManyRequests, "tutor.voiceEveryone", "the tutor's voice has read all it can for today")
		return
	}

	audio, err := s.Voice.Speak(r.Context(), text)
	if err != nil {
		if unerr := s.Store.UnspeakTutor(r.Context(), id); unerr != nil {
			s.Log.Warn("could not take back a failed reading", "error", unerr)
		}
		if errors.Is(err, tutor.ErrUpstream) {
			s.Log.Warn("tutor voice failed", "error", err)
			failCode(w, http.StatusBadGateway, "tutor.voiceUnreachable", "the tutor's voice could not read that just now")
			return
		}
		s.failErr(w, err, "read the answer aloud")
		return
	}
	defer audio.Close()
	w.Header().Set("Content-Type", "audio/mpeg")
	// The same sentence asked for again is the same sound: let the browser
	// keep it rather than pay for it twice.
	w.Header().Set("Cache-Control", "private, max-age=86400")
	w.WriteHeader(http.StatusOK)
	if _, err := io.Copy(w, audio); err != nil {
		s.Log.Debug("voice cut off on the way to the browser", "error", err)
	}
}

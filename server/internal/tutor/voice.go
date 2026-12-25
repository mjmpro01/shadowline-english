package tutor

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
)

// Voice reads the tutor's answers aloud with a cloud text-to-speech model, so
// the learner hears a natural voice rather than whichever one their browser
// has. Any OpenAI-compatible /v1/audio/speech endpoint will do; the default is
// OpenAI's own.
type Voice struct {
	BaseURL string
	APIKey  string
	Model   string
	// Name is the provider's voice: "coral", "nova", "alloy"…
	Name string
	// Instructions say how to speak, for models that take them
	// (gpt-4o-mini-tts). Empty sends none.
	Instructions string
	HTTP         *http.Client
}

// DefaultVoiceInstructions are sent to gpt-4o-mini-tts when nothing else is
// configured. The answers mix Vietnamese with the English being taught, so it
// is told to say each in its own accent.
const DefaultVoiceInstructions = "You are a warm, friendly English tutor talking with a learner. Speak naturally and clearly, at a relaxed conversational pace, with lively intonation. Say Vietnamese with a natural Vietnamese accent and English words or sentences with a clear American accent."

// MaxSpeech is the longest piece of text read in one request. The app sends
// an answer a sentence or two at a time, so this is room, not a target.
const MaxSpeech = 800

// Speak returns the text read aloud, as MP3. The caller closes it.
func (v *Voice) Speak(ctx context.Context, text string) (io.ReadCloser, error) {
	body := map[string]any{
		"model":           v.Model,
		"voice":           v.Name,
		"input":           text,
		"response_format": "mp3",
	}
	if v.Instructions != "" {
		body["instructions"] = v.Instructions
	}
	raw, err := json.Marshal(body)
	if err != nil {
		return nil, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(v.BaseURL, "/")+"/audio/speech", bytes.NewReader(raw))
	if err != nil {
		return nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+v.APIKey)
	client := v.HTTP
	if client == nil {
		client = defaultHTTP
	}
	res, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUpstream, err)
	}
	if res.StatusCode != http.StatusOK {
		detail, _ := io.ReadAll(io.LimitReader(res.Body, 512))
		res.Body.Close()
		return nil, fmt.Errorf("%w: speech endpoint said %d: %s", ErrUpstream, res.StatusCode, strings.TrimSpace(string(detail)))
	}
	return res.Body, nil
}

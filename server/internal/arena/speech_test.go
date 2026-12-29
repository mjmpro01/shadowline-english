package arena

import (
	"math/rand"
	"testing"
	"time"
)

func TestALineIsHeardWordByWord(t *testing.T) {
	for _, c := range []struct {
		line, said string
		missed     []string
	}{
		{"What time does the film start?", "what time does the film start", nil},
		{"What time does the film start?", "what time is the film stopped", []string{"does", "start?"}},
		{"I can't find my well-known book.", "I cannot find my well known book", nil},
		{"It's two o'clock.", "it is 2 o'clock", nil},
		{"I'm late.", "I am late", nil},
		{"The dog saw the cat.", "um the the dog saw a cat", []string{"the"}},
		{"I like it.", "", []string{"I", "like", "it."}},
		{"I like it.", "it like I", []string{"I", "like"}},
	} {
		words, share := Heard(c.line, c.said, nil)
		var missed []string
		for _, w := range words {
			if !w.Heard {
				missed = append(missed, w.Word)
			}
		}
		want := 1 - float64(len(c.missed))/float64(len(words))
		if len(missed) != len(c.missed) || share < want-1e-9 || share > want+1e-9 {
			t.Errorf("%q heard as %q: missed %q (%.2f), want %q", c.line, c.said, missed, share, c.missed)
		}
	}
	if _, share := Heard("sea", "see", func(a, b string) bool { return a == "sea" && b == "see" }); share != 1 {
		t.Error("a word that sounds the same was not heard")
	}
}

func TestABetterReadingHitsHarder(t *testing.T) {
	fight := func(share float64) Result {
		return Resolve(Fight{Atk: 20, OppAtk: 10, OppHP: 100, HP: 100, Right: share >= SayPass,
			Allowed: 20 * time.Second, Elapsed: SayElapsed(share, 20*time.Second)})
	}
	whole, most, pass, fail := fight(1), fight(0.8), fight(0.6), fight(0.5)
	if whole.Dealt != 32 || whole.Taken != 0 || !(whole.Dealt > most.Dealt && most.Dealt > pass.Dealt && pass.Dealt > 0) {
		t.Fatalf("dealt %d, %d, %d", whole.Dealt, most.Dealt, pass.Dealt)
	}
	if fail.Dealt != 0 || fail.Taken == 0 {
		t.Fatalf("half a line heard: %+v", fail)
	}
}

func TestWhatIsAskedToBeSaid(t *testing.T) {
	r := rand.New(rand.NewSource(1))
	ask := func(e Entry) map[string]bool {
		seen := map[string]bool{}
		for range 30 {
			q, ok := NewQuestion(AskSay, e, nil, r)
			if !ok || q.Answer != q.Prompt || q.Word != e.Word {
				t.Fatalf("%+v", q)
			}
			seen[q.Prompt] = true
		}
		return seen
	}
	if got := ask(Entry{Word: "ticket", Sentence: "I need a ticket."}); len(got) != 2 {
		t.Errorf("a word or its sentence: %v", got)
	}
	if got := ask(Entry{Word: "go", Sentence: "Let me go."}); len(got) != 1 || !got["Let me go."] {
		t.Errorf("a short word is said in its sentence: %v", got)
	}
	if got := ask(Entry{Word: "ticket", Sentence: "Tickets cost $12 each."}); len(got) != 1 || !got["ticket"] {
		t.Errorf("figures are not said: %v", got)
	}
}

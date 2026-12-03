package questions

import (
	"math"
	"testing"
	"time"
)

func TestTheSameComparisonAskedThreeWaysIsOneTopic(t *testing.T) {
	want := "diff:for|since"
	for _, q := range []string{
		"Since vs for — which one?",
		"What is the difference between since and for?",
		"Phân biệt since và for",
		"since và for khác nhau thế nào",
	} {
		if key, _ := Signature(q); key != want {
			t.Errorf("%q → %q, want %q", q, key, want)
		}
	}
}

func TestSimilarQuestionsJoinAndOthersStayApart(t *testing.T) {
	k1, w1 := Signature("How do I pronounce the TH sound in 'think'?")
	k2, w2 := Signature("How to pronounce th sound in think and thank")
	k3, w3 := Signature("When should I use the present perfect tense?")
	cands := []Candidate{{ID: "a", Key: k1, Words: w1}}
	if Match(k2, w2, cands) != 0 {
		t.Errorf("%q and %q should join (%.2f)", k1, k2, Jaccard(w1, w2))
	}
	if Match(k3, w3, cands) != -1 {
		t.Errorf("%q joined %q", k3, k1)
	}
	// A comparison joins only the same comparison.
	kd, wd := Signature("think vs thank")
	if Match(kd, wd, cands) != -1 {
		t.Error("a comparison joined a plain question")
	}
}

func TestShortQuestionsKeepTheirWords(t *testing.T) {
	if key, _ := Signature("in or on?"); key == "" {
		t.Fatal("a question of grammar words lost all of them")
	}
}

func TestWhatIsWorthAnArticle(t *testing.T) {
	keep := []Item{
		{Source: Reddit, Text: "Why do we say 'on the bus' but 'in the car'?"},
		{Source: StackExchange, Text: "Usage of 'would' in polite requests"},
		{Source: Reddit, Text: "Affect vs effect in formal writing"},
		{Source: SearchConsole, Text: "cách dùng since"},
		{Source: Manual, Text: "phân biệt make và do"},
	}
	drop := []Item{
		{Source: Reddit, Text: "Looking for a language exchange partner?"},
		{Source: Reddit, Text: "Best app to learn English?"},
		{Source: Reddit, Text: "I passed my IELTS today with band 8"},
		{Source: Reddit, Text: "Help?"},
		{Source: StackExchange, Text: "Can anyone recommend a good grammar book?"},
		{Source: Reddit, Text: "https://example.com check this out"},
	}
	for _, it := range keep {
		if !Worth(it) {
			t.Errorf("dropped %q", it.Text)
		}
	}
	for _, it := range drop {
		if Worth(it) {
			t.Errorf("kept %q", it.Text)
		}
	}
}

func TestWeightsAndFading(t *testing.T) {
	now := time.Now()
	w := Weight(Item{Source: Reddit, Score: 100, Comments: 40})
	if math.Abs(Faded(w, now.Add(-HalfLife), now)-w/2) > 1e-9 {
		t.Error("a month-old question does not count half")
	}
	if Weight(Item{Source: SearchConsole, Impressions: 1000, Clicks: 5}) <= Weight(Item{Source: SearchConsole, Impressions: 10}) {
		t.Error("more searches should weigh more")
	}
	if Weight(Item{Source: Manual}) != 3 {
		t.Error("a pasted question")
	}
	if !HasVietnamese("cách dùng since") || HasVietnamese("how to use since") {
		t.Error("language detection")
	}
}

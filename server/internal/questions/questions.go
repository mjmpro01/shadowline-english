// Package questions gathers the questions learners ask about English — from
// Reddit, Stack Exchange, the site's own Search Console queries, and what an
// admin pastes — groups the ones that ask the same thing into topics, and
// ranks the topics for the blog to answer.
//
// Only a question's text and its counts are kept, never who asked, and the
// text is never published: it is a topic to write about, in the blog's own
// words.
package questions

import (
	"context"
	"math"
	"time"
)

// Sources, as the questions table names them.
const (
	Reddit        = "reddit"
	StackExchange = "stackexchange"
	SearchConsole = "searchconsole"
	Manual        = "manual"
)

// An Item is one question as a source gives it.
type Item struct {
	Source      string
	ExternalID  string
	Text        string
	Lang        string
	URL         string
	Score       int
	Comments    int
	Views       int
	Impressions int
	Clicks      int
	Position    float64
}

// A Source fetches the questions asked since a time. Configured says whether
// it has what it needs to run; one that is not is skipped, not failed.
type Source interface {
	Name() string
	Configured() bool
	Fetch(ctx context.Context, since time.Time) ([]Item, error)
}

// HalfLife is how fast a question's weight fades: one seen a month ago counts
// half as much as one seen today.
const HalfLife = 30 * 24 * time.Hour

// Weight is how much one question says about how wanted its topic is, before
// fading with age.
func Weight(it Item) float64 {
	switch it.Source {
	case Reddit:
		return math.Log1p(float64(max(it.Score, 0))) + 0.5*math.Log1p(float64(max(it.Comments, 0)))
	case StackExchange:
		return math.Log1p(float64(max(it.Score, 0))) + math.Log1p(float64(max(it.Views, 0)))/3
	case SearchConsole:
		return 1.5*math.Log1p(float64(max(it.Impressions, 0))) + float64(max(it.Clicks, 0))
	default:
		return 3
	}
}

// Faded is a weight seen at lastSeen, as it counts now.
func Faded(weight float64, lastSeen, now time.Time) float64 {
	age := now.Sub(lastSeen)
	if age <= 0 {
		return weight
	}
	return weight * math.Pow(0.5, float64(age)/float64(HalfLife))
}

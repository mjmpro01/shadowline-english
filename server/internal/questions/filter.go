package questions

import (
	"regexp"
	"strings"
)

// questionStart are the ways a question opens, folded (no Vietnamese marks).
var questionStart = []string{
	"how ", "what ", "why ", "when ", "which ", "where ", "who ", "whom ", "whose ",
	"is ", "are ", "am ", "was ", "were ", "can ", "could ", "should ", "would ", "will ",
	"does ", "do ", "did ", "has ", "have ", "may ", "might ", "must ",
	"difference ", "meaning ", "usage ", "use of ", "correct ",
	"khi nao ", "tai sao ", "vi sao ", "cach ", "phan biet ", "lam sao ", "lam the nao ", "nghia ",
}

var questionInside = regexp.MustCompile(`\b(vs\.?|versus|difference between|hay la|nghia la gi|dung khi nao|khac nhau|la gi)\b`)

// offTopic are posts that ask for something other than an answer about
// English: a partner, an app, a resource, a moderator.
var offTopic = regexp.MustCompile(`\b(partner|looking for|language exchange|recommend|recommendation|app|apps|resource|resources|course|courses|book|books|podcast|youtube channel|discord|meta|mod|mods|moderator|survey|giveaway|promo|discount|hiring|job|tim ban|tim nguoi|xin tai lieu|xin link|khoa hoc)\b`)

// profanity is a short list: a post with these is not one to build on.
var profanity = regexp.MustCompile(`\b(fuck\w*|shit\w*|bitch\w*|cunt\w*|nigg\w*|fag\w*|porn\w*|sex\w*)\b`)

// Worth says whether a question is one an article could answer.
func Worth(it Item) bool {
	text := fold(it.Text)
	words := strings.Fields(text)
	least := 4
	if it.Source == SearchConsole {
		least = 2
	}
	if it.Source == Manual {
		least = 2
	}
	if len(words) < least || len(words) > 40 {
		return false
	}
	if offTopic.MatchString(text) || profanity.MatchString(text) {
		return false
	}
	if strings.HasPrefix(text, "http") || strings.Count(text, "http") > 0 && len(words) < 6 {
		return false
	}
	// Manual questions were chosen by somebody; search queries are what
	// people typed, question or not.
	if it.Source == Manual || it.Source == SearchConsole {
		return true
	}
	if strings.HasSuffix(strings.TrimSpace(it.Text), "?") || questionInside.MatchString(text) {
		return true
	}
	for _, start := range questionStart {
		if strings.HasPrefix(text, start) {
			return true
		}
	}
	return false
}

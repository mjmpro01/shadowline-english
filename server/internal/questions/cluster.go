package questions

import (
	"regexp"
	"sort"
	"strings"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

// fold lowercases a text and takes the Vietnamese marks off its letters, so
// "Phân biệt" and "phan biet" are the same words; punctuation becomes space.
// Fold is fold, for other packages.
func Fold(s string) string { return fold(s) }

func fold(s string) string {
	var b strings.Builder
	for _, r := range norm.NFD.String(strings.ToLower(s)) {
		switch {
		case unicode.Is(unicode.Mn, r):
		case r == 'đ':
			b.WriteRune('d')
		case r == '\'' || r == '’':
			// "don't" stays one word.
			b.WriteRune('\'')
		case unicode.IsLetter(r) || unicode.IsDigit(r):
			b.WriteRune(r)
		default:
			b.WriteRune(' ')
		}
	}
	return strings.Join(strings.Fields(b.String()), " ")
}

// HasVietnamese says whether a text is written in Vietnamese: it has a letter
// English never uses.
func HasVietnamese(s string) bool {
	return strings.ContainsAny(strings.ToLower(s), "ăâđêôơưàáạảãầấậẩẫằắặẳẵèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ")
}

// vietnameseWords are words of Vietnamese typed without its marks, as
// searches often are: "cach dung since".
var vietnameseWords = map[string]bool{"cach": true, "phan": true, "biet": true, "nghia": true, "khi": true,
	"nao": true, "gi": true, "tieng": true, "dung": true, "nhu": true, "the": false, "sao": true, "voi": true, "va": true}

// LangOf is the language a question is asked in: Vietnamese when it has a
// Vietnamese letter or at least two Vietnamese words typed without marks.
func LangOf(s string) string {
	if HasVietnamese(s) {
		return "vi"
	}
	n := 0
	for _, w := range strings.Fields(fold(s)) {
		if vietnameseWords[w] {
			n++
		}
	}
	if n >= 2 {
		return "vi"
	}
	return "en"
}

// filler are words every question has, which say nothing about which one it
// is: question words, the language itself, "use", "mean", pronouns.
var filler = map[string]bool{}

func init() {
	for _, w := range strings.Fields(`
		how what why when which where who whom whose is are am was were be been can could should would will
		does do did has have had may might must the a an to of in on at by with from about as it its it's
		this that these those i me my you your we our they their he she his her him there here
		and or but if so not no yes than then just also really very please help question questions
		english word words phrase phrases sentence sentences mean means meaning meanings use used using usage
		correct correctly right wrong grammar grammatically say saying said tell know understand difference
		between vs versus thing things way ways someone something native speaker speakers
		khi nao tai sao vi cach dung phan biet la gi trong tieng anh co khong nhu the nao va voi hay cua cho
		duoc mot nhung cac nay do minh ban toi nghia lam sao`) {
		filler[w] = true
	}
}

// stem trims the endings that make the same word look different: plurals,
// -ing, -ed.
func stem(w string) string {
	switch {
	case len(w) > 5 && strings.HasSuffix(w, "ing"):
		return w[:len(w)-3]
	case len(w) > 4 && strings.HasSuffix(w, "ies"):
		return w[:len(w)-3] + "y"
	case len(w) > 4 && strings.HasSuffix(w, "ed"):
		return w[:len(w)-2]
	case len(w) > 3 && strings.HasSuffix(w, "s") && !strings.HasSuffix(w, "ss"):
		return w[:len(w)-1]
	}
	return w
}

var comparisons = []*regexp.Regexp{
	regexp.MustCompile(`\bdifference between ([a-z']+(?: [a-z']+)?) and ([a-z']+(?: [a-z']+)?)\b`),
	regexp.MustCompile(`\bphan biet ([a-z']+) (?:va|voi) ([a-z']+)\b`),
	regexp.MustCompile(`\b([a-z']+) (?:vs|versus) ([a-z']+)\b`),
	regexp.MustCompile(`\b([a-z']+) (?:va|voi) ([a-z']+) khac nhau\b`),
}

// Signature is what a question is about: a comparison's two words when it is
// one ("since vs for", "difference between since and for", "phân biệt since
// và for" all give diff:for|since), and otherwise its words with the filler
// taken out — or all of them, if that leaves fewer than two.
func Signature(text string) (key string, words []string) {
	f := fold(text)
	for _, re := range comparisons {
		if m := re.FindStringSubmatch(f); m != nil {
			a, b := strings.TrimSpace(m[1]), strings.TrimSpace(m[2])
			if a != b {
				pair := []string{a, b}
				sort.Strings(pair)
				return "diff:" + pair[0] + "|" + pair[1], pair
			}
		}
	}
	all := strings.Fields(f)
	seen := map[string]bool{}
	var content, every []string
	for _, w := range all {
		s := stem(w)
		if seen[s] {
			continue
		}
		seen[s] = true
		every = append(every, s)
		if !filler[w] && !filler[s] {
			content = append(content, s)
		}
	}
	if len(content) < 2 {
		content = every
	}
	sort.Strings(content)
	if len(content) > 12 {
		content = content[:12]
	}
	return strings.Join(content, " "), content
}

// Jaccard is how much two sets of words overlap, 0 to 1.
func Jaccard(a, b []string) float64 {
	if len(a) == 0 || len(b) == 0 {
		return 0
	}
	in := map[string]bool{}
	for _, w := range a {
		in[w] = true
	}
	both := 0
	union := len(in)
	for _, w := range b {
		if in[w] {
			both++
		} else {
			union++
		}
	}
	return float64(both) / float64(union)
}

// Joins is how close two questions must be to share a topic.
const Joins = 0.5

// A Candidate is a topic a question could join.
type Candidate struct {
	ID    string
	Key   string
	Words []string
}

// Match is the topic a question belongs to among candidates in its language:
// the one with the same key, else the closest above Joins; -1 for none, and
// it makes a topic of its own.
func Match(key string, words []string, candidates []Candidate) int {
	best, bestAt := Joins, -1
	for i, c := range candidates {
		if c.Key == key {
			return i
		}
		// A comparison only joins another comparison of the same two words.
		if strings.HasPrefix(key, "diff:") || strings.HasPrefix(c.Key, "diff:") {
			continue
		}
		if j := Jaccard(words, c.Words); j >= best {
			best, bestAt = j, i
		}
	}
	return bestAt
}

// WordsOf is a topic key's words, for comparing.
func WordsOf(key string) []string {
	if pair, ok := strings.CutPrefix(key, "diff:"); ok {
		return strings.Split(pair, "|")
	}
	return strings.Fields(key)
}

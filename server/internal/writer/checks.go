package writer

import (
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/shadowline/server/internal/questions"
)

// An Article is what the model writes, in the shape it is asked for.
type Article struct {
	Title       string `json:"title"`
	Slug        string `json:"slug"`
	Description string `json:"description"`
	Keyword     string `json:"keyword"`
	Topic       string `json:"topic"`
	Body        string `json:"body_md"`
	FAQ         []struct {
		Q string `json:"q"`
		A string `json:"a"`
	} `json:"faq"`
}

// Limits an article is held to before it may be published.
const (
	MinWords = 500
	MaxWords = 3000
)

// LinkHosts are the sites an article may link to besides the blog itself:
// dictionaries and learning pages, nothing that sells.
var LinkHosts = []string{
	"dictionary.cambridge.org", "www.oxfordlearnersdictionaries.com", "www.merriam-webster.com",
	"www.bbc.co.uk", "en.wikipedia.org", "vi.wikipedia.org",
}

// banned are claims and mentions the blog does not make.
var banned = []struct {
	re  *regexp.Regexp
	why string
}{
	{regexp.MustCompile(`(?i)\b(giỏi|thành thạo|lưu loát|fluent|master)\b[^.\n]{0,40}\b(trong|in)\s+\d+\s*(ngày|tuần|days?|weeks?)`), "a promise of fluency in so many days"},
	{regexp.MustCompile(`(?i)\b(elsa|duolingo|cambly|babbel|busuu|memrise|praktika|langmaster|topica)\b`), "another product named"},
	{regexp.MustCompile(`(?i)(mã giảm giá|giảm giá|discount code|coupon|promo code|affiliate|khuyến mãi)`), "a discount or affiliate offer"},
	{regexp.MustCompile(`(?i)(as an ai|tôi là (một )?(ai|trí tuệ nhân tạo)|language model)`), "the model talking about itself"},
	{regexp.MustCompile(`(?i)<\s*(script|iframe|style|object|embed)`), "raw HTML"},
}

var markdownLink = regexp.MustCompile(`\[[^\]]*\]\(([^)\s]+)[^)]*\)`)
var codeSpan = regexp.MustCompile("`[^`\n]+`")
var heading = regexp.MustCompile(`(?m)^##\s+\S`)

// Check is what is wrong with an article by rule, in a sentence each; none
// means it may go on to be read. links are the blog's published paths.
func Check(a Article, lang string, links map[string]bool) []string {
	var issues []string
	add := func(format string, args ...any) { issues = append(issues, fmt.Sprintf(format, args...)) }

	if t := utf8.RuneCountInString(strings.TrimSpace(a.Title)); t < 10 || t > 120 {
		add("the title has %d characters; it should have 10 to 120", t)
	}
	if d := utf8.RuneCountInString(strings.TrimSpace(a.Description)); d < 50 || d > 200 {
		add("the description has %d characters; it should have 50 to 200", d)
	}
	words := len(strings.Fields(a.Body))
	if words < MinWords || words > MaxWords {
		add("the body has %d words; it should have %d to %d", words, MinWords, MaxWords)
	}
	if n := len(heading.FindAllString(a.Body, -1)); n < 3 {
		add("the body has %d sections (## headings); it should have at least 3", n)
	}
	if n := len(codeSpan.FindAllString(a.Body, -1)); n < 3 {
		add("the body has %d English examples in backticks; it should have at least 3", n)
	}
	if n := len(a.FAQ); n < 2 || n > 8 {
		add("the FAQ has %d questions; it should have 2 to 8", n)
	}
	for i, f := range a.FAQ {
		if strings.TrimSpace(f.Q) == "" || strings.TrimSpace(f.A) == "" {
			add("FAQ %d is missing its question or answer", i+1)
		}
	}
	text := a.Title + "\n" + a.Description + "\n" + a.Body
	for _, f := range a.FAQ {
		text += "\n" + f.Q + "\n" + f.A
	}
	for _, b := range banned {
		if b.re.MatchString(text) {
			add("it has %s", b.why)
		}
	}
	vietnamese := questions.HasVietnamese(a.Body)
	if lang == "vi" && !vietnamese {
		add("the Vietnamese article is not written in Vietnamese")
	}
	if lang == "en" && vietnameseShare(a.Body) > 0.05 {
		add("the English article is partly written in Vietnamese")
	}
	for _, m := range markdownLink.FindAllStringSubmatch(a.Body, -1) {
		if why := badLink(m[1], links); why != "" {
			add("the link %s %s", m[1], why)
		}
	}
	return issues
}

// badLink says what is wrong with a link, or "" when it may stay.
func badLink(dest string, links map[string]bool) string {
	u, err := url.Parse(dest)
	if err != nil {
		return "does not parse"
	}
	if u.Scheme == "" && u.Host == "" {
		if strings.HasPrefix(u.Path, "/blog/") && !links[strings.TrimSuffix(u.Path, "/")] {
			return "goes to an article that is not published"
		}
		if !strings.HasPrefix(u.Path, "/blog/") && u.Path != "/" {
			return "goes nowhere on the site"
		}
		return ""
	}
	if u.Scheme != "https" {
		return "is not https"
	}
	for _, h := range LinkHosts {
		if u.Host == h {
			return ""
		}
	}
	return "leaves for a site not on the list"
}

// vietnameseShare is how many of a text's words carry a Vietnamese letter.
func vietnameseShare(s string) float64 {
	words := strings.Fields(s)
	if len(words) == 0 {
		return 0
	}
	n := 0
	for _, w := range words {
		if questions.HasVietnamese(w) {
			n++
		}
	}
	return float64(n) / float64(len(words))
}

package writer

import (
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/shadowline/server/internal/tutor"
)

// Budgets for each answer, in tokens: a whole article with its FAQ, and a
// review of one.
const (
	ArticleBudget = 6000
	ReviewBudget  = 800
)

const shape = `Answer with JSON only, no prose and no code fence, exactly in this shape:
{"title": "...", "slug": "...", "description": "...", "keyword": "...", "topic": "...", "body_md": "...", "faq": [{"q": "...", "a": "..."}]}`

const rules = `Rules for every article:
- Original writing that answers the question better than a forum thread: explain why, not only what.
- body_md is Markdown, 900 to 1600 words. Start with a short answer in the first paragraph, then sections with "## " headings (at least 4). No "# " heading: the title is shown above it.
- Every English example goes in backticks, like ` + "`I have lived here since 2020.`" + `, followed by its meaning. Give IPA in slashes for the key words, like /sɪns/.
- Include a section on common mistakes (wrong → right), and a short exercise of 3 to 5 items with the answers after it.
- No promises such as fluent in N days, no other apps, courses or brands, no discount codes or affiliate links.
- Links only to these blog articles when one truly helps: %s; and to dictionary entries on dictionary.cambridge.org or www.oxfordlearnersdictionaries.com. No other links.
- title: at most 70 characters, with the keyword in it. description: 140 to 160 characters, what the reader will learn. keyword: the phrase a learner would search for. topic: one or two words, like "Ngữ pháp" or "Grammar". slug: lowercase ASCII words joined by hyphens.
- faq: 3 to 5 questions a reader would still have, each answered in one to three sentences.
- Never mention that you are an AI or a language model.`

const writeVietnamese = `You write articles for the Shadowline English blog, read by Vietnamese people learning English. Shadowline is an app for practising spoken English by shadowing short clips.

Write one article in Vietnamese, with English examples, that answers the topic the editor gives. The editor also lists questions learners really asked about it: answer what they were confused about, but do not quote them or say where they came from.

` + rules + `

` + shape

const adaptEnglish = `You adapt articles from the Shadowline English blog for readers who learn English and read in English. Shadowline is an app for practising spoken English by shadowing short clips.

The editor gives you the Vietnamese article as JSON. Write its English version: the same teaching, rewritten for an English-language reader rather than translated line by line. Drop anything that only matters to Vietnamese speakers, and keep the examples, the mistakes section, the exercise and the FAQ.

` + rules + `

` + shape

const review = `You review an article for the Shadowline English blog before it is published, as a careful English teacher and editor.

Check that:
- every English example and explanation is correct, and the IPA is right;
- it actually answers the topic, clearly, for a learner;
- nothing is made up (no invented statistics, studies or quotes);
- it is written entirely in %s, apart from the English examples;
- it reads naturally and does not repeat itself.

Answer with JSON only: {"pass": true or false, "issues": ["...", "..."]}. Fail it only for problems a reader would notice; list each one in a short sentence.`

// WriteMessages asks for the Vietnamese article on a topic.
func WriteMessages(topic string, asked []string, links []string) []tutor.Message {
	var b strings.Builder
	fmt.Fprintf(&b, "Topic: %s\n", topic)
	if len(asked) > 0 {
		b.WriteString("Questions learners asked about it:\n")
		for _, q := range asked {
			fmt.Fprintf(&b, "- %s\n", q)
		}
	}
	return []tutor.Message{
		{Role: "system", Content: fmt.Sprintf(writeVietnamese, linkList(links))},
		{Role: "user", Content: b.String()},
	}
}

// AdaptMessages asks for the English version of a Vietnamese article.
func AdaptMessages(vi Article, links []string) []tutor.Message {
	body, _ := json.Marshal(vi)
	return []tutor.Message{
		{Role: "system", Content: fmt.Sprintf(adaptEnglish, linkList(links))},
		{Role: "user", Content: "Vietnamese article:\n" + string(body)},
	}
}

// ReviewMessages asks for a second read of an article.
func ReviewMessages(a Article, lang string) []tutor.Message {
	body, _ := json.Marshal(a)
	language := "Vietnamese"
	if lang == "en" {
		language = "English"
	}
	return []tutor.Message{
		{Role: "system", Content: fmt.Sprintf(review, language)},
		{Role: "user", Content: "Article:\n" + string(body)},
	}
}

// ReviseMessages asks for an article again, with what was wrong with it.
func ReviseMessages(first []tutor.Message, a Article, issues []string) []tutor.Message {
	body, _ := json.Marshal(a)
	return append(append([]tutor.Message{}, first...),
		tutor.Message{Role: "assistant", Content: string(body)},
		tutor.Message{Role: "user", Content: "Revise the article to fix these problems, and keep everything else that was good:\n- " +
			strings.Join(issues, "\n- ") + "\n\n" + shape},
	)
}

func linkList(links []string) string {
	if len(links) == 0 {
		return "(none yet)"
	}
	return strings.Join(links, ", ")
}

// ErrGarbled is an answer that is not the JSON asked for.
var ErrGarbled = errors.New("the model's answer was not the article asked for")

// object is the JSON object in an answer, even with words or a fence around.
func object(answer string) (string, bool) {
	start, end := strings.Index(answer, "{"), strings.LastIndex(answer, "}")
	if start < 0 || end <= start {
		return "", false
	}
	return answer[start : end+1], true
}

// ParseArticle reads an article from the model's answer.
func ParseArticle(answer string) (Article, error) {
	var a Article
	obj, ok := object(answer)
	if !ok {
		return a, ErrGarbled
	}
	if err := json.Unmarshal([]byte(obj), &a); err != nil {
		return a, fmt.Errorf("%w: %v", ErrGarbled, err)
	}
	if strings.TrimSpace(a.Title) == "" || strings.TrimSpace(a.Body) == "" {
		return a, ErrGarbled
	}
	return a, nil
}

// Verdict is a review's answer.
type Verdict struct {
	Pass   bool     `json:"pass"`
	Issues []string `json:"issues"`
}

// ParseVerdict reads a review. One that cannot be read fails, so nothing is
// published unread.
func ParseVerdict(answer string) Verdict {
	var v Verdict
	obj, ok := object(answer)
	if !ok || json.Unmarshal([]byte(obj), &v) != nil {
		return Verdict{Pass: false, Issues: []string{"the review could not be read"}}
	}
	if !v.Pass && len(v.Issues) == 0 {
		v.Issues = []string{"the reviewer did not pass it"}
	}
	return v
}

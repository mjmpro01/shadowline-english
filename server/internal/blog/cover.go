package blog

import (
	"strings"
	"unicode"
)

// An article's cover: one of eight drawn for the blog, picked from what the
// article is about. The app shows it as /ui/blog-<key>.webp; the public site
// serves it as /assets/blog/<key>.jpg for link previews.

// coverRules are tried in order, against the topic, then the keyword, then the
// title; the first word or phrase found wins.
var coverRules = []struct {
	key   string
	words []string
}{
	{"pronunciation", []string{"pronunciation", "pronounce", "phát âm", "accent", "ipa", "stress", "intonation", "ngữ điệu", "trọng âm", "shadowing"}},
	{"exams", []string{"ielts", "toeic", "toefl", "exam", "exams", "test", "kỳ thi", "đề thi", "luyện thi"}},
	{"grammar", []string{"grammar", "ngữ pháp", "tense", "tenses", "conditional", "passive", "bị động", "câu điều kiện", "vs", "phân biệt", "giới từ", "preposition"}},
	{"vocabulary", []string{"vocabulary", "từ vựng", "words", "idiom", "idioms", "thành ngữ", "phrasal", "collocation", "collocations"}},
	{"work", []string{"work", "business", "office", "email", "interview", "phỏng vấn", "công việc", "công sở", "meeting", "career"}},
	{"travel", []string{"travel", "du lịch", "airport", "sân bay", "hotel", "khách sạn", "trip"}},
	{"speaking", []string{"speaking", "speak", "conversation", "giao tiếp", "small talk", "listening", "luyện nghe", "luyện nói"}},
}

// CoverDefault is the cover of an article that matches none of the rules.
const CoverDefault = "study"

// Covers lists every cover there is, for the files to exist for each.
func Covers() []string {
	out := []string{CoverDefault}
	for _, r := range coverRules {
		out = append(out, r.key)
	}
	return out
}

// CoverFor picks an article's cover from its topic, keyword and title.
func CoverFor(topic, keyword, title string) string {
	for _, text := range []string{topic, keyword, title} {
		padded := " " + coverWords(text) + " "
		for _, r := range coverRules {
			for _, w := range r.words {
				if strings.Contains(padded, " "+w+" ") {
					return r.key
				}
			}
		}
	}
	return CoverDefault
}

// coverWords is text lowercased with everything but letters and digits made a
// single space, so a rule matches whole words only ("thi" is not in "thích").
func coverWords(text string) string {
	return strings.Join(strings.FieldsFunc(strings.ToLower(text), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	}), " ")
}

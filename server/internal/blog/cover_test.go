package blog

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/shadowline/server/internal/store"
)

func TestAnArticleGetsTheCoverOfWhatItIsAbout(t *testing.T) {
	for _, c := range []struct{ topic, keyword, title, want string }{
		{"Ngữ pháp", "since vs for", "", "grammar"},
		{"", "since vs for", "", "grammar"},
		{"Phát âm", "", "", "pronunciation"},
		{"", "", "How to pronounce th", "pronunciation"},
		{"", "IELTS speaking part 2", "", "exams"},
		{"Từ vựng", "", "", "vocabulary"},
		{"", "", "Email tiếng Anh cho công việc", "work"},
		{"", "", "Tiếng Anh ở sân bay", "travel"},
		{"Giao tiếp", "", "", "speaking"},
		{"", "", "Cách học mỗi ngày", "study"},
		{"", "", "Thích học tiếng Anh", "study"}, // "thích" is not "thi"
	} {
		if got := CoverFor(c.topic, c.keyword, c.title); got != c.want {
			t.Errorf("CoverFor(%q, %q, %q) = %q, want %q", c.topic, c.keyword, c.title, got, c.want)
		}
	}
}

// Every cover has its picture, in the app and on the public site.
func TestEveryCoverHasItsPictures(t *testing.T) {
	root := filepath.Join("..", "..", "..")
	for _, key := range Covers() {
		for _, p := range []string{
			filepath.Join(root, "app", "public", "ui", "blog-"+key+".webp"),
			filepath.Join(root, "landing", "assets", "blog", key+".jpg"),
		} {
			if _, err := os.Stat(p); err != nil {
				t.Errorf("no picture for cover %q: %v", key, err)
			}
		}
	}
}

// An article's page offers its cover to link previews, full size.
func TestAnArticlePageSharesItsCover(t *testing.T) {
	var out strings.Builder
	a := store.Article{Lang: "vi", Slug: "phan-biet-since-va-for", Title: "Phân biệt since và for", Topic: "Ngữ pháp",
		BodyMD: "Một bài viết.", CreatedAt: time.Now(), UpdatedAt: time.Now()}
	if err := ArticlePage(&out, Site{Origin: "https://example.com", App: "https://app.example.com"}, a, nil, false); err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{
		`<meta property="og:image" content="https://example.com/assets/blog/grammar.jpg">`,
		`<meta name="twitter:card" content="summary_large_image">`,
		`"image":"https://example.com/assets/blog/grammar.jpg"`,
	} {
		if !strings.Contains(out.String(), want) {
			t.Errorf("the page has no %s", want)
		}
	}
}

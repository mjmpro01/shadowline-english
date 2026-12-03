package blog

import (
	"strings"
	"testing"

	"github.com/shadowline/server/internal/store"
)

func TestAHeadingKeepsItsWordsInItsAnchor(t *testing.T) {
	got := string(Markdown("## Since dùng với mốc thời gian\n\n## Since dùng với mốc thời gian"))
	if !strings.Contains(got, `id="since-dung-voi-moc-thoi-gian"`) || !strings.Contains(got, `id="since-dung-voi-moc-thoi-gian-1"`) {
		t.Fatal(got)
	}
}

func TestOnlyWhatIsSafeReachesThePage(t *testing.T) {
	got := string(Markdown(
		"<script>alert(1)</script>\n\n[x](javascript:alert(1)) [own](https://site.example/blog/) [app](https://app.example/) "+
			"[away](https://elsewhere.example/a) [rel](/blog/en/)",
		"https://site.example", "https://app.example"))
	if strings.Contains(got, "<script") || strings.Contains(got, "javascript:") {
		t.Errorf("unsafe HTML went through: %s", got)
	}
	for _, want := range []string{
		`<a href="https://site.example/blog/">own</a>`,
		`<a href="https://app.example/">app</a>`,
		`<a href="https://elsewhere.example/a" rel="nofollow noopener noreferrer" target="_blank">away</a>`,
		`<a href="/blog/en/">rel</a>`,
	} {
		if !strings.Contains(got, want) {
			t.Errorf("missing %s in %s", want, got)
		}
	}
}

func TestAnExcerptIsPlainAndShort(t *testing.T) {
	got := Excerpt("## Title\n\nThis is **bold** and `code` and a long sentence that goes on and on for a while.", 40)
	if strings.ContainsAny(got, "*`#") || len([]rune(got)) > 41 || !strings.HasSuffix(got, "…") {
		t.Fatalf("%q", got)
	}
}

func TestASlugFromAVietnameseTitle(t *testing.T) {
	for title, want := range map[string]string{
		"Phân biệt since và for":       "phan-biet-since-va-for",
		"Đọc đúng âm /θ/ trong 5 phút": "doc-dung-am-trong-5-phut",
		"!!!":                          "bai-viet",
	} {
		if got := store.ArticleSlug(title); got != want {
			t.Errorf("%q → %q, want %q", title, got, want)
		}
	}
}

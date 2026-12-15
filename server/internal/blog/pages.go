package blog

import (
	"embed"
	"encoding/json"
	"fmt"
	"html/template"
	"io"
	"strings"
	"time"

	"github.com/shadowline/server/internal/store"
)

//go:embed templates/*.html
var files embed.FS

var pages = template.Must(template.New("").Funcs(template.FuncMap{
	"date": func(t *time.Time, lang string) string {
		if t == nil {
			return ""
		}
		v := t.In(vietnam)
		if lang == "vi" {
			return fmt.Sprintf("%d/%d/%d", v.Day(), int(v.Month()), v.Year())
		}
		return v.Format("2 January 2006")
	},
	"iso": func(t *time.Time) string {
		if t == nil {
			return ""
		}
		return t.UTC().Format(time.RFC3339)
	},
}).ParseFS(files, "templates/*.html"))

var vietnam = func() *time.Location {
	if loc, err := time.LoadLocation("Asia/Ho_Chi_Minh"); err == nil {
		return loc
	}
	return time.FixedZone("ICT", 7*3600)
}()

// Site is where the blog lives and where it sends readers.
type Site struct {
	// Origin is the public site the blog is read on, e.g.
	// https://shadowline-english.com — its canonical links use it.
	Origin string
	// App is where "practise this" sends a reader.
	App string
}

// Words are the few fixed words of the blog's pages, per language.
type Words struct {
	Blog, BlogTitle, BlogIntro, Home, Author, Published, Updated, ReadOther, OtherLang,
	FAQ, CTATitle, CTABody, CTAButton, Newer, Older, Empty, Listen,
	GoneTitle, GoneBody, MissingTitle, MissingBody, BackToBlog string
}

var words = map[string]Words{
	"vi": {
		Blog: "Blog", BlogTitle: "Blog học tiếng Anh", Home: "Trang chủ",
		BlogIntro: "Mẹo phát âm, từ vựng, ngữ pháp và cách luyện nói tiếng Anh mỗi ngày — viết cho người Việt.",
		Author:    "Đội ngũ Shadowline", Published: "Đăng ngày", Updated: "Cập nhật",
		ReadOther: "Read in English", OtherLang: "en",
		FAQ: "Câu hỏi thường gặp", CTATitle: "Luyện nói ngay với Shadowline",
		CTABody:   "Nghe người bản xứ, nói theo và xem bạn khớp đến đâu — miễn phí, ngay trên trình duyệt.",
		CTAButton: "Luyện shadowing miễn phí", Newer: "← Bài mới hơn", Older: "Bài cũ hơn →",
		Empty: "Chưa có bài viết nào. Quay lại sau nhé!", Listen: "Nghe",
		GoneTitle: "Bài viết này đã được gỡ", GoneBody: "Bài này không còn trên Shadowline nữa. Mời bạn đọc các bài khác.",
		MissingTitle: "Không tìm thấy bài viết", MissingBody: "Địa chỉ này không có bài nào. Mời bạn đọc các bài khác.",
		BackToBlog: "Về Blog",
	},
	"en": {
		Blog: "Blog", BlogTitle: "Learn English blog", Home: "Home",
		BlogIntro: "Pronunciation tips, vocabulary, grammar and everyday speaking practice for English learners.",
		Author:    "The Shadowline team", Published: "Published", Updated: "Updated",
		ReadOther: "Đọc bằng tiếng Việt", OtherLang: "vi",
		FAQ: "Frequently asked questions", CTATitle: "Practise speaking with Shadowline",
		CTABody:   "Listen to a native speaker, say it after them and see how close you got — free, in your browser.",
		CTAButton: "Practise shadowing for free", Newer: "← Newer posts", Older: "Older posts →",
		Empty: "No articles yet. Check back soon!", Listen: "Listen",
		GoneTitle: "This article has been taken down", GoneBody: "It is no longer on Shadowline. Have a look at the others.",
		MissingTitle: "Article not found", MissingBody: "There is no article at this address. Have a look at the others.",
		BackToBlog: "Back to the blog",
	},
}

// Path is where an article, or the blog's front page, is read: Vietnamese at
// /blog/, English at /blog/en/.
func Path(lang, slug string) string {
	base := "/blog/"
	if lang == "en" {
		base = "/blog/en/"
	}
	return base + slug
}

// page is what every template is given.
type page struct {
	Lang        string
	W           Words
	Site        Site
	Title       string
	Description string
	Canonical   string
	NoIndex     bool
	Alternates  []alternate
	JSONLD      []template.JS
	BlogPath    string
	// Image is the page's picture for link previews: an article's cover, or
	// the app's icon.
	Image string

	// An article.
	Article *store.Article
	Body    template.HTML
	Other   *alternate

	// A list.
	List      []listed
	NewerURL  string
	OlderURL  string
	FeedURL   string
	Gone      bool
	MessageTo string
}

type alternate struct {
	Lang, Href string
}

type listed struct {
	Title, Description, Href, Topic string
	PublishedAt                     *time.Time
}

func ld(v any) template.JS {
	b, _ := json.Marshal(v) // json.Marshal escapes <, > and &, so this is safe in a script
	return template.JS(b)   //nolint:gosec // see above
}

// ArticlePage writes an article's page. other is its published other language,
// if any; preview marks a draft shown to an admin, kept out of search.
func ArticlePage(out io.Writer, site Site, a store.Article, other *store.Article, preview bool) error {
	w := words[a.Lang]
	url := site.Origin + Path(a.Lang, a.Slug)
	description := a.Description
	if description == "" {
		description = Excerpt(a.BodyMD, 160)
	}
	p := page{
		Lang: a.Lang, W: w, Site: site, Title: a.Title, Description: description, Canonical: url,
		NoIndex: preview, Article: &a, Body: Markdown(a.BodyMD, site.Origin, site.App),
		BlogPath: Path(a.Lang, ""),
		Image:    site.Origin + "/assets/blog/" + CoverFor(a.Topic, a.Keyword, a.Title) + ".jpg",
	}
	if other != nil {
		alt := alternate{Lang: other.Lang, Href: site.Origin + Path(other.Lang, other.Slug)}
		p.Other = &alt
		p.Alternates = []alternate{{a.Lang, url}, alt}
		vi := url
		if a.Lang != "vi" {
			vi = alt.Href
		}
		p.Alternates = append(p.Alternates, alternate{"x-default", vi})
	}
	published := a.PublishedAt
	if published == nil {
		published = &a.CreatedAt
	}
	p.JSONLD = append(p.JSONLD,
		ld(map[string]any{
			"@context":         "https://schema.org",
			"@type":            "Article",
			"headline":         a.Title,
			"description":      description,
			"inLanguage":       a.Lang,
			"mainEntityOfPage": url,
			"image":            p.Image,
			"datePublished":    published.UTC().Format(time.RFC3339),
			"dateModified":     a.UpdatedAt.UTC().Format(time.RFC3339),
			"author":           map[string]any{"@type": "Organization", "name": w.Author, "url": site.Origin + "/"},
			"publisher": map[string]any{
				"@type": "Organization", "name": "Shadowline English",
				"logo": map[string]any{"@type": "ImageObject", "url": site.Origin + "/assets/icon-512.png"},
			},
		}),
		ld(map[string]any{
			"@context": "https://schema.org",
			"@type":    "BreadcrumbList",
			"itemListElement": []map[string]any{
				{"@type": "ListItem", "position": 1, "name": w.Home, "item": site.Origin + "/"},
				{"@type": "ListItem", "position": 2, "name": w.Blog, "item": site.Origin + Path(a.Lang, "")},
				{"@type": "ListItem", "position": 3, "name": a.Title, "item": url},
			},
		}),
	)
	if len(a.FAQ) > 0 {
		qs := make([]map[string]any, 0, len(a.FAQ))
		for _, f := range a.FAQ {
			qs = append(qs, map[string]any{
				"@type": "Question", "name": f.Q,
				"acceptedAnswer": map[string]any{"@type": "Answer", "text": f.A},
			})
		}
		p.JSONLD = append(p.JSONLD, ld(map[string]any{"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": qs}))
	}
	return pages.ExecuteTemplate(out, "article.html", p)
}

// IndexPage writes one page of a language's list of articles.
func IndexPage(out io.Writer, site Site, lang string, list []store.Article, pageNo int, more bool) error {
	w := words[lang]
	canonical := site.Origin + Path(lang, "")
	if pageNo > 1 {
		canonical += fmt.Sprintf("?page=%d", pageNo)
	}
	p := page{
		Lang: lang, W: w, Site: site, Title: w.BlogTitle, Description: w.BlogIntro, Canonical: canonical,
		BlogPath: Path(lang, ""), FeedURL: Path(lang, "rss.xml"),
		Alternates: []alternate{
			{"vi", site.Origin + Path("vi", "")}, {"en", site.Origin + Path("en", "")},
			{"x-default", site.Origin + Path("vi", "")},
		},
	}
	if pageNo > 1 {
		p.Title = fmt.Sprintf("%s — %d", w.BlogTitle, pageNo)
		p.NewerURL = Path(lang, "")
		if pageNo > 2 {
			p.NewerURL += fmt.Sprintf("?page=%d", pageNo-1)
		}
	}
	if more {
		p.OlderURL = Path(lang, "") + fmt.Sprintf("?page=%d", pageNo+1)
	}
	for _, a := range list {
		d := a.Description
		if d == "" {
			d = Excerpt(a.BodyMD, 160)
		}
		p.List = append(p.List, listed{Title: a.Title, Description: d, Href: Path(lang, a.Slug), Topic: a.Topic, PublishedAt: a.PublishedAt})
	}
	return pages.ExecuteTemplate(out, "index.html", p)
}

// MessagePage writes the page for an article taken down (gone) or never there.
func MessagePage(out io.Writer, site Site, lang string, gone bool) error {
	w := words[lang]
	title, body := w.MissingTitle, w.MissingBody
	if gone {
		title, body = w.GoneTitle, w.GoneBody
	}
	return pages.ExecuteTemplate(out, "message.html", page{
		Lang: lang, W: w, Site: site, Title: title, Description: body, NoIndex: true,
		BlogPath: Path(lang, ""), Gone: gone,
	})
}

// Sitemap writes every published article, in both languages, with each one's
// other language beside it.
func Sitemap(out io.Writer, site Site, all []store.Article) error {
	byPair := map[string][]store.Article{}
	for _, a := range all {
		byPair[a.PairID.String()] = append(byPair[a.PairID.String()], a)
	}
	var b strings.Builder
	b.WriteString(`<?xml version="1.0" encoding="UTF-8"?>` + "\n")
	b.WriteString(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">` + "\n")
	for _, lang := range []string{"vi", "en"} {
		fmt.Fprintf(&b, "  <url><loc>%s</loc><changefreq>daily</changefreq></url>\n", xmlEscape(site.Origin+Path(lang, "")))
	}
	for _, a := range all {
		fmt.Fprintf(&b, "  <url>\n    <loc>%s</loc>\n    <lastmod>%s</lastmod>\n",
			xmlEscape(site.Origin+Path(a.Lang, a.Slug)), a.UpdatedAt.UTC().Format("2006-01-02"))
		if pair := byPair[a.PairID.String()]; len(pair) > 1 {
			for _, p := range pair {
				fmt.Fprintf(&b, "    <xhtml:link rel=\"alternate\" hreflang=\"%s\" href=\"%s\"/>\n", p.Lang, xmlEscape(site.Origin+Path(p.Lang, p.Slug)))
			}
		}
		b.WriteString("  </url>\n")
	}
	b.WriteString("</urlset>\n")
	_, err := io.WriteString(out, b.String())
	return err
}

// Feed writes an RSS feed of a language's latest articles.
func Feed(out io.Writer, site Site, lang string, list []store.Article) error {
	w := words[lang]
	var b strings.Builder
	b.WriteString(`<?xml version="1.0" encoding="UTF-8"?>` + "\n")
	b.WriteString(`<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>` + "\n")
	fmt.Fprintf(&b, "<title>%s — Shadowline English</title>\n<link>%s</link>\n<description>%s</description>\n<language>%s</language>\n",
		xmlEscape(w.BlogTitle), xmlEscape(site.Origin+Path(lang, "")), xmlEscape(w.BlogIntro), lang)
	fmt.Fprintf(&b, "<atom:link href=\"%s\" rel=\"self\" type=\"application/rss+xml\"/>\n", xmlEscape(site.Origin+Path(lang, "rss.xml")))
	for _, a := range list {
		d := a.Description
		if d == "" {
			d = Excerpt(a.BodyMD, 200)
		}
		link := site.Origin + Path(lang, a.Slug)
		date := a.CreatedAt
		if a.PublishedAt != nil {
			date = *a.PublishedAt
		}
		fmt.Fprintf(&b, "<item><title>%s</title><link>%s</link><guid isPermaLink=\"true\">%s</guid><pubDate>%s</pubDate><description>%s</description></item>\n",
			xmlEscape(a.Title), xmlEscape(link), xmlEscape(link), date.UTC().Format(time.RFC1123Z), xmlEscape(d))
	}
	b.WriteString("</channel></rss>\n")
	_, err := io.WriteString(out, b.String())
	return err
}

func xmlEscape(s string) string {
	return strings.NewReplacer("&", "&amp;", "<", "&lt;", ">", "&gt;", `"`, "&quot;", "'", "&apos;").Replace(s)
}

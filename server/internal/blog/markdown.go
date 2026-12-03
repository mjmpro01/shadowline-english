// Package blog renders the public blog: articles written in Markdown, served as
// plain HTML pages search engines can read, with their sitemap and feeds.
package blog

import (
	"bytes"
	"html/template"
	"net/url"
	"strconv"
	"strings"

	"github.com/yuin/goldmark"
	"github.com/yuin/goldmark/ast"
	"github.com/yuin/goldmark/extension"
	"github.com/yuin/goldmark/parser"
	"github.com/yuin/goldmark/text"
	"github.com/yuin/goldmark/util"

	"github.com/shadowline/server/internal/store"
)

// Markdown turns an article's body into HTML. It is safe to put on a page as
// it is: raw HTML in the source is dropped rather than passed through, and
// links that could run script are left out by goldmark. A link to another site
// is marked as not vouched for and opens in a new tab; a heading 1 in the body
// becomes a 2, since the page's title is its one h1.
func Markdown(md string, own ...string) template.HTML {
	conv := goldmark.New(
		goldmark.WithExtensions(extension.GFM),
		goldmark.WithParserOptions(
			parser.WithAutoHeadingID(),
			parser.WithASTTransformers(util.Prioritized(&rewriter{own: own}, 100)),
		),
	)
	var out bytes.Buffer
	ctx := parser.NewContext(parser.WithIDs(&headingIDs{seen: map[string]bool{}}))
	if err := conv.Convert([]byte(md), &out, parser.WithContext(ctx)); err != nil {
		return ""
	}
	// goldmark's renderer is not WithUnsafe: raw HTML is already replaced by a
	// comment, and javascript: or data: links are dropped.
	return template.HTML(out.String()) //nolint:gosec // see above
}

// rewriter is what Markdown does to the tree before it is written out.
type rewriter struct {
	// own are the origins whose links are this site's.
	own []string
}

func (w *rewriter) Transform(doc *ast.Document, _ text.Reader, _ parser.Context) {
	_ = ast.Walk(doc, func(n ast.Node, entering bool) (ast.WalkStatus, error) {
		if !entering {
			return ast.WalkContinue, nil
		}
		switch node := n.(type) {
		case *ast.Heading:
			if node.Level == 1 {
				node.Level = 2
			}
		case *ast.Link:
			if w.external(string(node.Destination)) {
				node.SetAttributeString("rel", []byte("nofollow noopener noreferrer"))
				node.SetAttributeString("target", []byte("_blank"))
			}
		}
		return ast.WalkContinue, nil
	})
}

// external says whether a link leaves the site: a relative link stays, and so
// does one to an origin of the site's own.
func (w *rewriter) external(dest string) bool {
	u, err := url.Parse(dest)
	if err != nil {
		return true
	}
	if u.Scheme == "" && u.Host == "" {
		return false
	}
	for _, o := range w.own {
		if ou, err := url.Parse(o); err == nil && ou.Host != "" && ou.Host == u.Host {
			return false
		}
	}
	return true
}

// headingIDs names a heading's anchor the way an article's slug is made, so a
// Vietnamese heading keeps its words ("Since dùng với…" → since-dung-voi-…)
// rather than losing every letter with a mark. A repeat gets -1, -2, ….
type headingIDs struct{ seen map[string]bool }

func (h *headingIDs) Generate(value []byte, _ ast.NodeKind) []byte {
	base := store.ArticleSlug(string(value))
	id := base
	for n := 1; h.seen[id]; n++ {
		id = base + "-" + strconv.Itoa(n)
	}
	h.seen[id] = true
	return []byte(id)
}

func (h *headingIDs) Put(value []byte) { h.seen[string(value)] = true }

// Excerpt is the first words of a Markdown body as plain text, for a list or
// a feed when an article has no description.
func Excerpt(md string, max int) string {
	var b strings.Builder
	for _, line := range strings.Split(md, "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") || strings.HasPrefix(line, "|") {
			continue
		}
		line = strings.NewReplacer("**", "", "__", "", "`", "", "*", "", "> ", "").Replace(line)
		if b.Len() > 0 {
			b.WriteByte(' ')
		}
		b.WriteString(line)
		if b.Len() >= max {
			break
		}
	}
	s := []rune(b.String())
	if len(s) <= max {
		return string(s)
	}
	cut := string(s[:max])
	if i := strings.LastIndex(cut, " "); i > max/2 {
		cut = cut[:i]
	}
	return cut + "…"
}

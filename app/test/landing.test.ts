import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The home page is static HTML outside the app; these keep its way to the
// blog from being lost in an edit.
const html = readFileSync(new URL('../../landing/index.html', import.meta.url), 'utf8')
const i18n = readFileSync(new URL('../../landing/i18n.js', import.meta.url), 'utf8')

describe('the home page', () => {
  it('links to the blog in its header and in both languages in its footer', () => {
    const nav = /<nav class="nav-links"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? ''
    expect(nav).toContain('data-blog-link')
    expect(nav).toContain('href="/blog/en/"')
    const footer = /<footer[\s\S]*?<\/footer>/.exec(html)?.[0] ?? ''
    expect(footer).toContain('href="/blog/"')
    expect(footer).toContain('href="/blog/en/"')
  })

  it('has every blog label in Vietnamese', () => {
    for (const key of ['nav.blog', 'footer.blogVi', 'footer.blogEn']) {
      expect(html).toContain(`data-i18n="${key}"`)
      expect(i18n).toContain(`'${key}':`)
    }
  })
})

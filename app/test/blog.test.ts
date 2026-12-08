import { describe, expect, it } from 'vitest'
import { blogAppPath } from '../src/lib/blog'

const here = 'https://app.example/blog/vi/since-va-for'
const site = 'https://site.example'

describe('blogAppPath', () => {
  it('follows the site blog inside the app', () => {
    expect(blogAppPath('/blog/', here, site)).toBe('/blog?lang=vi')
    expect(blogAppPath('/blog/en/', here, site)).toBe('/blog?lang=en')
    expect(blogAppPath('/blog/phan-biet-since-va-for', here, site)).toBe('/blog/vi/phan-biet-since-va-for')
    expect(blogAppPath('/blog/en/since-vs-for', here, site)).toBe('/blog/en/since-vs-for')
    expect(blogAppPath('https://site.example/blog/en/since-vs-for', here, site)).toBe('/blog/en/since-vs-for')
  })

  it('keeps the app’s own links and leaves the rest to the browser', () => {
    expect(blogAppPath('/library?x=1', here, site)).toBe('/library?x=1')
    expect(blogAppPath('https://site.example/', here, site)).toBeNull()
    expect(blogAppPath('https://site.example/blog/sitemap.xml', here, site)).toBeNull()
    expect(blogAppPath('https://dictionary.cambridge.org/x', here, site)).toBeNull()
    expect(blogAppPath('http://[bad', here, site)).toBeNull()
  })
})

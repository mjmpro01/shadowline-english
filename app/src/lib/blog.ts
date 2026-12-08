/**
 * Where a link inside an article goes when it is read in the app.
 *
 * Articles are written for the public site, so their own links point at its
 * blog: `/blog/<slug>` for Vietnamese, `/blog/en/<slug>` for English, and the
 * two lists. In the app the same articles live at `/blog/<lang>/<slug>`, so a
 * link to the site's blog — relative, or spelled out with the site's address —
 * is followed inside the app. Anything else on the app's own address is
 * followed as it is; a link anywhere else is left to the browser (null).
 */
export function blogAppPath(href: string, here: string, siteOrigin: string): string | null {
  let url: URL
  try {
    url = new URL(href, here)
  } catch {
    return null
  }
  const app = new URL(here).origin
  if (url.origin !== app && url.origin !== siteOrigin) return null
  const path = url.pathname.replace(/\/+$/, '') || '/'
  if (path === '/blog') return '/blog?lang=vi'
  if (path === '/blog/en') return '/blog?lang=en'
  const en = /^\/blog\/en\/([^/]+)$/.exec(path)
  if (en) return `/blog/en/${en[1]}`
  const vi = /^\/blog\/([^/]+)$/.exec(path)
  if (vi && !vi[1].endsWith('.xml')) return `/blog/vi/${vi[1]}`
  // The site's other pages are not the app's.
  if (url.origin !== app) return null
  return url.pathname + url.search + url.hash
}

/** The date an article went out, the way the learner's language writes it. */
export function postDate(iso: string | null, locale: string): string {
  return iso ? new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' }) : ''
}

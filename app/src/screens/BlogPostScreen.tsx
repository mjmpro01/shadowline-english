import { useMemo } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { useI18n } from '../i18n'
import { blogAppPath, postDate } from '../lib/blog'
import { useRemote } from '../lib/remote'
import { canSpeak, sayable, speak } from '../lib/speak'
import { repository, type BlogLang } from '../repository'

/**
 * The article's body with a 🔊 after every English example written in
 * backticks, so a learner can hear the phrase the article is about. The HTML
 * is the server's own rendering of the article; this only adds buttons.
 */
function withSayButtons(html: string, label: (phrase: string) => string): string {
  if (!canSpeak() || typeof DOMParser === 'undefined') return html
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html')
  for (const code of Array.from(doc.body.querySelectorAll('code'))) {
    if (code.closest('pre')) continue
    const phrase = code.textContent ?? ''
    if (!sayable(phrase)) continue
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = 'blog-say'
    button.setAttribute('data-say', phrase)
    button.setAttribute('aria-label', label(phrase))
    button.textContent = '🔊'
    code.after(button)
  }
  return doc.body.innerHTML
}

/** One article from the blog, read inside the app. */
export function BlogPostScreen() {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const { lang = 'vi', slug = '' } = useParams()
  const key = `${lang}/${slug}`
  const remote = useRemote(key, () => repository.blogPost(lang as BlogLang, slug))
  const post = remote.state === 'ready' ? remote.value : null

  const body = useMemo(() => (post ? withSayButtons(post.html, (p) => t('blog.say', p)) : ''), [post, t])
  const siteOrigin = useMemo(() => {
    try {
      return post ? new URL(post.url).origin : ''
    } catch {
      return ''
    }
  }, [post])

  // One listener for the whole body: the buttons above say their phrase, and
  // the article's own links to the blog stay inside the app.
  const onClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    const say = target.closest<HTMLButtonElement>('.blog-say')
    if (say) {
      e.preventDefault()
      speak(say.dataset.say ?? '')
      return
    }
    const link = target.closest('a')
    if (!link || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return
    const to = blogAppPath(link.getAttribute('href') ?? '', window.location.href, siteOrigin)
    if (to) {
      e.preventDefault()
      navigate(to)
    }
  }

  if (remote.state === 'loading') return <Loading />
  if (remote.state === 'error') {
    const missing = remote.status === 404 || remote.status === 410
    return (
      <div className="stack gap-4 blog">
        <Link className="blog-back" to={`/blog?lang=${lang}`}>
          ← {t('blog.back')}
        </Link>
        <div className="card elev-sm blog-empty" role="alert">
          <span aria-hidden="true">📰</span>
          <div>{missing ? t('blog.gone') : remote.message}</div>
        </div>
      </div>
    )
  }

  const value = remote.value
  return (
    <article className="stack gap-4 blog blog-post" lang={value.lang}>
      <Link className="blog-back" to={`/blog?lang=${value.lang}`}>
        ← {t('blog.back')}
      </Link>
      <header className="stack gap-2">
        <div className="row gap-2 wrap">
          {value.topic && <span className="tag tag-outline">{value.topic}</span>}
          <span className="card-meta">{postDate(value.publishedAt, locale)}</span>
        </div>
        <h1 className="blog-post-title">{value.title}</h1>
        <p className="blog-post-lead">{value.description}</p>
        <img
          className="blog-cover blog-post-cover"
          src={`/ui/blog-${value.cover || 'study'}.webp`}
          alt=""
          aria-hidden="true"
          width={1200}
          height={630}
          decoding="async"
        />
        <div className="row gap-2 wrap">
          {value.other && (
            <Link className="btn btn-secondary" to={`/blog/${value.other.lang}/${value.other.slug}`}>
              {t(value.other.lang === 'en' ? 'blog.readEn' : 'blog.readVi')}
            </Link>
          )}
          <a className="btn btn-ghost" href={value.url} target="_blank" rel="noopener">
            {t('blog.onWeb')} ↗
          </a>
        </div>
      </header>

      {/* The server's own rendering: Markdown with raw HTML dropped. */}
      <div className="card elev-sm blog-prose" onClick={onClick} dangerouslySetInnerHTML={{ __html: body }} />

      {value.faq.length > 0 && (
        <section className="stack gap-2" aria-labelledby="blog-faq">
          <h2 id="blog-faq" className="card-kicker" style={{ margin: 0 }}>
            {t('blog.faq')}
          </h2>
          {value.faq.map((item, i) => (
            <details key={i} className="card elev-sm blog-faq">
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </section>
      )}

      <div className="card elev-sm blog-cta row between wrap gap-3">
        <div className="stack gap-1">
          <strong>{t('blog.ctaTitle')}</strong>
          <span className="card-meta">{t('blog.ctaBody')}</span>
        </div>
        <Link className="btn btn-primary" to="/library">
          <Icon name="book-open" size={16} />
          {t('blog.ctaButton')}
        </Link>
      </div>
    </article>
  )
}

import { useEffect, useState } from 'react'
import { KnightNote } from '../components/Art'
import { Link, useSearchParams } from 'react-router-dom'
import { Loading } from '../components/LoadState'
import { useI18n } from '../i18n'
import { postDate } from '../lib/blog'
import { explain } from '../lib/errors'
import { repository, type BlogCard, type BlogLang } from '../repository'

/**
 * The blog inside the app: the articles about learning English that the public
 * site carries, listed newest first, in Vietnamese or in English.
 */
export function BlogScreen() {
  const { t, locale } = useI18n()
  const [params, setParams] = useSearchParams()
  const lang: BlogLang = params.get('lang') === 'en' || (!params.get('lang') && locale === 'en') ? 'en' : 'vi'

  const [posts, setPosts] = useState<BlogCard[] | null>(null)
  const [more, setMore] = useState(false)
  const [page, setPage] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)

  useEffect(() => {
    let wanted = true
    repository
      .blogPosts(lang, 1)
      .then((list) => {
        if (!wanted) return
        setPosts(list.posts)
        setMore(list.more)
        setPage(1)
        setError(null)
      })
      .catch((err: unknown) => {
        if (wanted) setError(explain(err, t, t('common.loadFailed')))
      })
    return () => {
      wanted = false
    }
    // `t` changes with the language, which is not a reason to fetch again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang])

  const loadMore = async () => {
    setLoadingMore(true)
    try {
      const list = await repository.blogPosts(lang, page + 1)
      setPosts((current) => [...(current ?? []), ...list.posts])
      setMore(list.more)
      setPage(page + 1)
    } catch (err) {
      setError(explain(err, t, t('common.loadFailed')))
    } finally {
      setLoadingMore(false)
    }
  }

  const choose = (next: BlogLang) => {
    if (next === lang) return
    setPosts(null)
    setParams({ lang: next }, { replace: true })
  }

  return (
    <div className="stack gap-6 blog">
      <div className="row between wrap gap-3" style={{ alignItems: 'flex-end' }}>
        <div>
          <h1 style={{ marginBottom: 2 }}>{t('blog.title')}</h1>
          <div className="card-meta">{t('blog.intro')}</div>
        </div>
        <div className="board-tabs" role="tablist" aria-label={t('blog.language')}>
          {(['vi', 'en'] as const).map((one) => (
            <button
              type="button"
              key={one}
              role="tab"
              aria-selected={lang === one}
              className="board-tab"
              onClick={() => choose(one)}
            >
              {t(one === 'vi' ? 'blog.lang.vi' : 'blog.lang.en')}
            </button>
          ))}
        </div>
      </div>

      {error !== null && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
      {posts === null && error === null && <Loading />}
      {posts !== null && posts.length === 0 && (
        <div className="card elev-sm blog-empty">
          <KnightNote mood="news" size={110}>
            <div>{t('blog.empty')}</div>
          </KnightNote>
        </div>
      )}

      {posts !== null && posts.length > 0 && (
        <ul className="blog-list">
          {posts.map((post) => (
            <li key={post.id}>
              <Link className="card elev-sm blog-card" to={`/blog/${post.lang}/${post.slug}`} data-testid="blog-card">
                <img
                  className="blog-cover"
                  src={`/ui/blog-${post.cover || 'study'}.webp`}
                  alt=""
                  aria-hidden="true"
                  width={1200}
                  height={630}
                  loading="lazy"
                  decoding="async"
                />
                <div className="row gap-2 wrap blog-card-meta">
                  {post.topic && <span className="tag tag-outline">{post.topic}</span>}
                  <span className="card-meta">{postDate(post.publishedAt, locale)}</span>
                </div>
                <h2 className="blog-card-title">{post.title}</h2>
                <p className="blog-card-desc">{post.description}</p>
                <span className="blog-card-read">{t('blog.read')} →</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {more && (
        <button
          type="button"
          className="btn btn-secondary"
          style={{ alignSelf: 'center' }}
          disabled={loadingMore}
          onClick={() => void loadMore()}
        >
          {t('blog.more')}
        </button>
      )}
    </div>
  )
}

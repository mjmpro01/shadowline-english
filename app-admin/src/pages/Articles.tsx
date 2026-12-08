import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ConfirmDelete } from '../components/ConfirmDelete'
import { Icon } from '../components/Icon'
import { Loading } from '../components/LoadState'
import { useT } from '../i18n'
import { ApiError } from '../lib/api'
import { repository, type Article, type ArticleInput, type ArticleLang, type BlogSite } from '../repository'

const EMPTY: ArticleInput = {
  lang: 'vi',
  slug: '',
  title: '',
  description: '',
  bodyMd: '',
  faq: [],
  keyword: '',
  topic: '',
}

function inputOf(article: Article): ArticleInput {
  const { lang, slug, title, description, bodyMd, faq, keyword, topic, pairId } = article
  return { lang, slug, title, description, bodyMd, faq, keyword, topic, pairId }
}

const STATUS_TAG = { draft: 'tag tag-outline', published: 'tag tag-good', unpublished: 'tag tag-neutral' } as const

/** What the editor is open on: an article, a new one, or the other language
 *  of an article that has one language so far. */
type Editing = { article: Article } | { input: ArticleInput; pairOf?: Article; topic?: string }

/** A new article asked for by address: "Write an article" on a question topic
 *  opens /articles?new=1&lang=vi&keyword=…&topic=<id>. */
function asked(params: URLSearchParams): Editing | null {
  if (params.get('new') !== '1') return null
  const lang: ArticleLang = params.get('lang') === 'en' ? 'en' : 'vi'
  const keyword = (params.get('keyword') ?? '').slice(0, 120)
  return { input: { ...EMPTY, lang, keyword }, topic: params.get('topic') ?? undefined }
}

/**
 * Whether the public blog can be read: the site's web server has to pass /blog
 * on to the API, and until it does every article published here is invisible.
 */
function SiteCheck() {
  const t = useT()
  const [site, setSite] = useState<BlogSite | null>(null)
  const [checking, setChecking] = useState(false)

  const check = useCallback(async () => {
    setChecking(true)
    try {
      setSite(await repository.blogSite())
    } catch {
      setSite(null)
    } finally {
      setChecking(false)
    }
  }, [])

  useEffect(() => {
    // Every setState inside check() but the first runs after an await.
    // eslint-disable-next-line react/set-state-in-effect
    void check()
  }, [check])

  if (site === null) return null
  if (site.reachable) {
    return (
      <div className="card-meta" data-testid="blog-site" data-reachable="">
        <span className="tag tag-good">{t('articles.site.ok')}</span>{' '}
        <a href={site.url} target="_blank" rel="noreferrer">
          {site.url}
        </a>
      </div>
    )
  }
  return (
    <div className="card elev-sm stack gap-2 site-check" role="status" data-testid="blog-site">
      <div className="row gap-2 wrap" style={{ alignItems: 'center' }}>
        <span className="tag tag-warn">{t('articles.site.offTag')}</span>
        <strong>{t('articles.site.off', site.url)}</strong>
      </div>
      <div className="card-meta">
        {site.status ? t('articles.site.status', site.status) : t('articles.site.noAnswer')} {t('articles.site.fix')}
      </div>
      <button type="button" className="btn btn-secondary" style={{ alignSelf: 'flex-start' }} disabled={checking} onClick={() => void check()}>
        {t('articles.site.again')}
      </button>
    </div>
  )
}

/**
 * The blog's articles: written here in Markdown, in Vietnamese and in English,
 * and published to the public site's /blog/ when ready.
 */
export function Articles() {
  const t = useT()
  const [articles, setArticles] = useState<Article[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [params, setParams] = useSearchParams()
  const [editing, setEditing] = useState<Editing | null>(() => asked(params))
  const [deleting, setDeleting] = useState<Article | null>(null)

  const load = useCallback(async () => {
    try {
      setArticles(await repository.articles())
      setError(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load the articles.')
    }
  }, [])

  useEffect(() => {
    // Every setState inside load() runs after an await.
    // eslint-disable-next-line react/set-state-in-effect
    void load()
  }, [load])

  const replace = (next: Article) =>
    setArticles((current) => {
      const rest = (current ?? []).filter((a) => a.id !== next.id)
      return [next, ...rest]
    })

  const act = async (run: () => Promise<Article>) => {
    try {
      replace(await run())
      setError(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change that.')
    }
  }

  const remove = async (article: Article) => {
    setDeleting(null)
    try {
      await repository.deleteArticle(article.id)
      setArticles((current) => current?.filter((a) => a.id !== article.id) ?? null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete that.')
    }
  }

  if (editing !== null) {
    return (
      <ArticleEditor
        editing={editing}
        onClose={() => {
          setEditing(null)
          if (params.get('new')) setParams({}, { replace: true })
        }}
        onSaved={(saved) => {
          // A topic written about is done with.
          const topic = 'topic' in editing ? editing.topic : undefined
          if (topic) void repository.setTopicState(topic, 'used', saved.pairId).catch(() => undefined)
          if (params.get('new')) setParams({}, { replace: true })
          replace(saved)
          setEditing(null)
        }}
      />
    )
  }

  const pairs = new Map<string, Article[]>()
  for (const a of articles ?? []) pairs.set(a.pairId, [...(pairs.get(a.pairId) ?? []), a])

  return (
    <div className="stack gap-3">
      <div className="row between wrap gap-2">
        <div>
          <h1 style={{ marginBottom: 2 }}>{t('articles.title')}</h1>
          <div className="card-meta">{t('articles.subtitle')}</div>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setEditing({ input: EMPTY })}>
          {t('articles.new')}
        </button>
      </div>

      <SiteCheck />

      {error !== null && (
        <div className="card-meta" role="alert">
          {error}
        </div>
      )}
      {articles === null && error === null && <Loading />}
      {articles !== null && articles.length === 0 && <div className="card-meta">{t('articles.none')}</div>}

      {articles?.map((article) => {
        const partner = pairs.get(article.pairId)?.find((a) => a.id !== article.id)
        const other: ArticleLang = article.lang === 'vi' ? 'en' : 'vi'
        return (
          <div className="card elev-sm row gap-3 banner-row" key={article.id} data-testid={`article-${article.slug}`}>
            <div className="stack gap-1" style={{ flex: 1, minWidth: 0 }}>
              <div className="row gap-1 wrap">
                <span className="card-title">{article.title}</span>
                <span className={STATUS_TAG[article.status]}>{t(`articles.status.${article.status}`)}</span>
                <span className="tag tag-outline">{t(`articles.lang.${article.lang}`)}</span>
                {article.source === 'agent' && <span className="tag tag-outline">{t('articles.agent')}</span>}
              </div>
              {article.description && <div className="card-meta">{article.description}</div>}
              <div className="card-meta mono">
                {new URL(article.url).pathname}
                {article.topic && ` · ${article.topic}`}
                {article.publishedAt && ` · ${t('articles.published', new Date(article.publishedAt).toLocaleDateString())}`}
              </div>
            </div>
            <div className="row gap-1 wrap" style={{ justifyContent: 'flex-end' }}>
              {article.status === 'published' ? (
                <>
                  <a className="btn btn-ghost" href={article.url} target="_blank" rel="noreferrer">
                    {t('articles.view')}
                  </a>
                  <button type="button" className="btn btn-secondary" onClick={() => void act(() => repository.unpublishArticle(article.id))}>
                    {t('articles.unpublish')}
                  </button>
                </>
              ) : (
                <button type="button" className="btn btn-secondary" onClick={() => void act(() => repository.publishArticle(article.id))}>
                  {t('articles.publish')}
                </button>
              )}
              {!partner && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    setEditing({
                      input: { ...EMPTY, lang: other, pairId: article.pairId, topic: article.topic, keyword: article.keyword, faq: [] },
                      pairOf: article,
                    })
                  }
                >
                  {other === 'en' ? t('articles.addEnglish') : t('articles.addVietnamese')}
                </button>
              )}
              <button type="button" className="btn btn-secondary" onClick={() => setEditing({ article })}>
                {t('articles.edit')}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => setDeleting(article)}>
                {t('common.delete')}
              </button>
            </div>
          </div>
        )
      })}

      {deleting !== null && (
        <ConfirmDelete
          title={t('articles.deleteTitle')}
          body={t('articles.deleteBody', deleting.title)}
          onCancel={() => setDeleting(null)}
          onConfirm={() => void remove(deleting)}
        />
      )}
    </div>
  )
}

/** An article being written: the fields search engines read, the Markdown
 *  body beside how the site will show it, and the questions it answers. */
function ArticleEditor({
  editing,
  onClose,
  onSaved,
}: {
  editing: Editing
  onClose: () => void
  onSaved: (article: Article) => void
}) {
  const t = useT()
  const existing = 'article' in editing ? editing.article : null
  const pairOf = 'pairOf' in editing ? editing.pairOf : undefined
  const [input, setInput] = useState<ArticleInput>(() => ('article' in editing ? inputOf(editing.article) : editing.input))
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [preview, setPreview] = useState<string | null>(null)

  const set = <K extends keyof ArticleInput>(key: K, value: ArticleInput[K]) =>
    setInput((current) => ({ ...current, [key]: value }))

  const setFaq = (i: number, patch: Partial<{ q: string; a: string }>) =>
    set(
      'faq',
      input.faq.map((f, j) => (j === i ? { ...f, ...patch } : f)),
    )

  // The preview follows the body a moment after typing stops.
  useEffect(() => {
    const body = input.bodyMd
    const timer = window.setTimeout(() => {
      repository
        .previewArticle(body)
        .then((got) => setPreview(got.html))
        .catch(() => setPreview(null))
    }, 400)
    return () => window.clearTimeout(timer)
  }, [input.bodyMd])

  const save = async (publish: boolean) => {
    setSaving(true)
    setProblem(null)
    try {
      let saved = existing ? await repository.updateArticle(existing.id, input) : await repository.createArticle(input)
      if (publish && saved.status !== 'published') saved = await repository.publishArticle(saved.id)
      onSaved(saved)
    } catch (err) {
      // The server's own sentence: it is the one place that knows every rule.
      setProblem(err instanceof ApiError ? err.message : 'Could not save the article.')
      setSaving(false)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void save(false)
  }

  const title = existing ? t('articles.editTitle') : t('articles.newTitle')
  return (
    <form className="stack gap-4 article-form" onSubmit={submit} aria-label={title}>
      <div className="row between wrap gap-2">
        <div className="stack gap-1">
          <button type="button" className="btn btn-ghost" style={{ alignSelf: 'flex-start' }} onClick={onClose}>
            <Icon name="chevron-left" size={14} />
            {t('articles.back')}
          </button>
          <h1 style={{ margin: 0 }}>{title}</h1>
          {pairOf && <div className="card-meta">{t('articles.pairOf', pairOf.title)}</div>}
        </div>
        <div className="row gap-1">
          <button type="submit" className="btn btn-secondary" disabled={saving}>
            {saving ? t('articles.saving') : existing ? t('articles.saveChanges') : t('articles.save')}
          </button>
          {existing?.status !== 'published' && (
            <button type="button" className="btn btn-primary" disabled={saving} onClick={() => void save(true)}>
              {t('articles.saveAndPublish')}
            </button>
          )}
        </div>
      </div>

      {problem !== null && (
        <div className="card-meta" role="alert">
          {problem}
        </div>
      )}

      <div className="row gap-2 wrap">
        <label className="stack gap-1" style={{ flex: '0 1 140px' }}>
          <span className="card-kicker">{t('articles.fieldLang')}</span>
          <select
            className="input"
            value={input.lang}
            disabled={existing !== null || pairOf !== undefined}
            onChange={(e) => set('lang', e.target.value as ArticleLang)}
          >
            <option value="vi">{t('articles.lang.vi')}</option>
            <option value="en">{t('articles.lang.en')}</option>
          </select>
        </label>
        <label className="stack gap-1" style={{ flex: '2 1 320px' }}>
          <span className="card-kicker">{t('articles.fieldTitle')}</span>
          <input className="input" required maxLength={120} value={input.title} onChange={(e) => set('title', e.target.value)} />
        </label>
      </div>
      <div className="row gap-2 wrap">
        <label className="stack gap-1" style={{ flex: '2 1 260px' }}>
          <span className="card-kicker">{t('articles.fieldSlug')}</span>
          <input
            className="input mono"
            maxLength={80}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            placeholder="phan-biet-since-va-for"
            value={input.slug}
            onChange={(e) => set('slug', e.target.value.toLowerCase())}
          />
        </label>
        <label className="stack gap-1" style={{ flex: '1 1 160px' }}>
          <span className="card-kicker">{t('articles.fieldKeyword')}</span>
          <input className="input" maxLength={120} value={input.keyword} onChange={(e) => set('keyword', e.target.value)} />
        </label>
        <label className="stack gap-1" style={{ flex: '1 1 140px' }}>
          <span className="card-kicker">{t('articles.fieldTopic')}</span>
          <input className="input" maxLength={40} value={input.topic} onChange={(e) => set('topic', e.target.value)} />
        </label>
      </div>
      <label className="stack gap-1">
        <span className="card-kicker">{t('articles.fieldDescription')}</span>
        <textarea
          className="input"
          rows={2}
          maxLength={200}
          value={input.description}
          onChange={(e) => set('description', e.target.value)}
        />
        <span className="card-meta">{t('articles.descriptionCount', [...input.description].length)}</span>
      </label>

      <div className="article-editor">
        <label className="stack gap-1">
          <span className="card-kicker">{t('articles.fieldBody')}</span>
          <span className="card-meta">{t('articles.bodyHint')}</span>
          <textarea
            className="input mono"
            rows={24}
            maxLength={100000}
            value={input.bodyMd}
            onChange={(e) => set('bodyMd', e.target.value)}
          />
        </label>
        <section className="stack gap-1" aria-label={t('articles.preview')}>
          <span className="card-kicker">{t('articles.preview')}</span>
          <div
            className="card elev-sm article-preview"
            data-testid="article-preview"
            // Rendered by the server's Markdown, which drops raw HTML.
            dangerouslySetInnerHTML={{ __html: preview ?? '' }}
          />
        </section>
      </div>

      <section className="stack gap-2" aria-labelledby="article-faq">
        <h2 id="article-faq" className="card-kicker" style={{ margin: 0 }}>
          {t('articles.faqTitle')}
        </h2>
        {input.faq.map((f, i) => (
          <div key={i} className="card elev-sm stack gap-2">
            <label className="stack gap-1">
              <span className="card-kicker">{t('articles.faqQ')}</span>
              <input className="input" maxLength={200} value={f.q} onChange={(e) => setFaq(i, { q: e.target.value })} />
            </label>
            <label className="stack gap-1">
              <span className="card-kicker">{t('articles.faqA')}</span>
              <textarea className="input" rows={2} maxLength={1000} value={f.a} onChange={(e) => setFaq(i, { a: e.target.value })} />
            </label>
            <button
              type="button"
              className="btn btn-ghost"
              style={{ alignSelf: 'flex-start' }}
              onClick={() => set('faq', input.faq.filter((_, j) => j !== i))}
            >
              {t('articles.remove')}
            </button>
          </div>
        ))}
        <button
          type="button"
          className="btn btn-secondary"
          style={{ alignSelf: 'flex-start' }}
          disabled={input.faq.length >= 12}
          onClick={() => set('faq', [...input.faq, { q: '', a: '' }])}
        >
          {t('articles.addFaq')}
        </button>
      </section>
    </form>
  )
}

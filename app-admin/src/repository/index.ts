import { api, ApiError } from '../lib/api'
import type {
  CaptionLine,
  Episode,
  Playlist,
  Section,
  SectionPatch,
  Profile,
  Services,
  Transcript,
  Video,
} from '../data/types'

/**
 * Everything the console asks of the API.
 *
 * Its own client rather than the learner app's repository: that one carries
 * takes, vocabulary, flashcards, dubs and a leaderboard, and a console will
 * never call any of it. What is here is the studio's endpoints and the two
 * session ones.
 */

export interface StudioClips {
  clips: Video[]
  total: number
}

/**
 * An upload and how far it has got.
 *
 * Almost nothing here is a stored status. Whether the words are still coming,
 * whether the clips still owe a picture, whether any of it was published are all
 * read out of the job tables when the row is asked for — see
 * `server/internal/store/uploads.go`. `uploadState` is the exception: it is the
 * one thing only the transfer itself knows.
 */
export interface Upload {
  id: string
  name: string
  title: string
  /** Where on the file server it was taken from, when it came by auto import. */
  importedFrom: string
  hasVideo: boolean
  bytes: number
  seconds: number
  uploadState: 'uploading' | 'stored' | 'failed'
  error: string
  published: boolean
  clips: number
  /** Clips in the library with no sound of their own: a take against one is kept
   *  and measured, but not scored. */
  clipsWithoutAudio: number
  cutsLeft: number
  cutsFailed: number
  /** Why the cutter gave up, when it kept a reason. */
  cutError: string
  transcript: 'none' | 'pending' | 'ready' | 'failed'
  transcribeAttempts: number
  transcribeError: string
  playlistId: string | null
  playlistTitle: string
  status: UploadStatus
  createdAt: string
}

/** The statuses an upload passes through, in order. */
export type UploadStatus =
  | 'uploading'
  | 'upload-failed'
  | 'transcribing'
  | 'transcribe-failed'
  | 'ready'
  | 'cutting'
  | 'cut-failed'
  | 'done'

export interface UploadPage {
  uploads: Upload[]
  total: number
}

export interface PlaylistPage {
  playlist: Playlist
  episodes: Episode[]
}

export interface NewClipInput {
  title: string
  source: string
  playlist: string
  categories: string[]
  timestamp: string
  durationSeconds: number
  summary: string
  captions: CaptionLine[]
  /** The upload this clip is cut from, when it is a video. Set it and the
   *  server queues the cut; leave it out and the clip is audio only. */
  sourceId?: string
  startSeconds?: number
  endSeconds?: number
}

export interface ClipPatch {
  title?: string
  playlist?: string
  categories?: string[]
  featured?: boolean
  summary?: string
  captions?: CaptionLine[]
}

export interface PlaylistPatch {
  title?: string
  description?: string
  hot?: boolean
  position?: number
}

export interface EpisodePatch {
  title?: string
  playlistId?: string
  position?: number
  published?: boolean
}

/** An announcement on a learner's screen, as `server/internal/store/banners.go`
 *  keeps it. */
export interface Banner {
  id: string
  title: string
  body: string
  linkUrl: string
  linkLabel: string
  imageUrl: string
  placement: BannerPlacement
  /** The app language it is for, or '' for everybody. */
  locale: string
  startsAt: string | null
  endsAt: string | null
  enabled: boolean
  position: number
  createdAt: string
  updatedAt: string
}

export type BannerPlacement = 'dashboard' | 'library'

/** Everything the form writes; the same shape creates and replaces. */
export type BannerInput = Omit<Banner, 'id' | 'imageUrl' | 'createdAt' | 'updatedAt'>

/** A dialogue for learners to read aloud, as `server/internal/store/dialogues.go`
 *  keeps it. */
export interface DialogueLine {
  speaker: 'A' | 'B'
  name: string
  text: string
  /** What it means in Vietnamese. */
  vi: string
  /** The clip of the video this line is said in, for a video dialogue. */
  clipId?: string
}

export interface DialoguePhrase {
  phrase: string
  note: string
}

export type DialogueLevel = 'A1' | 'A2' | 'B1' | 'B2'

export const DIALOGUE_LEVELS: DialogueLevel[] = ['A1', 'A2', 'B1', 'B2']

/** Everything the editor writes; the same shape creates and replaces, and is
 *  what a drafted dialogue comes back as. */
export interface DialogueInput {
  title: string
  /** In Vietnamese: where this is and who is talking. */
  situation: string
  topic: string
  level: DialogueLevel
  lines: DialogueLine[]
  phrases: DialoguePhrase[]
  published: boolean
  position: number
}

/** A blog article, one language of it, as `server/internal/store/articles.go`
 *  keeps it; `url` is where the public site shows it. */
export type ArticleLang = 'vi' | 'en'
export type ArticleStatus = 'draft' | 'published' | 'unpublished'

export interface ArticleFAQ {
  q: string
  a: string
}

export interface ArticleInput {
  pairId?: string | null
  lang: ArticleLang
  slug: string
  title: string
  description: string
  bodyMd: string
  faq: ArticleFAQ[]
  keyword: string
  topic: string
}

/** What the console found when it asked the public site for the blog. */
export interface BlogSite {
  url: string
  reachable: boolean
  status: number
  error?: string
}

export interface Article extends ArticleInput {
  id: string
  pairId: string
  status: ArticleStatus
  source: 'manual' | 'agent'
  publishedAt: string | null
  createdAt: string
  updatedAt: string
  url: string
}

/** A topic: questions learners asked that ask the same thing, gathered for
 *  the blog to answer (`server/internal/questions`). */
export type TopicState = 'new' | 'pinned' | 'skipped' | 'used'
export type QuestionSource = 'reddit' | 'stackexchange' | 'searchconsole' | 'manual'

export interface QuestionSample {
  source: QuestionSource
  text: string
  url: string
  score: number
  comments: number
  impressions: number
}

export interface QuestionTopic {
  id: string
  key: string
  lang: ArticleLang
  title: string
  state: TopicState
  score: number
  questions: number
  articlePair: string | null
  sources: QuestionSource[]
  samples: QuestionSample[]
  covered: boolean
}

export interface QuestionRun {
  source: string
  ranAt: string
  ok: boolean
  fetched: number
  added: number
  error: string
}

export interface QuestionSourceStatus {
  source: QuestionSource
  configured: boolean
  setting: string
  lastRun: QuestionRun | null
}

/** The writer agent, as `server/internal/writer` runs it. */
export interface WriterSettings {
  enabled: boolean
  perWeek: number
  /** ISO weekdays, Monday 1 to Sunday 7, on Vietnam's clock. */
  publishDays: number[]
  publishHour: number
  autoPublish: boolean
}

export type WriterRunStatus = 'running' | 'published' | 'draft' | 'failed' | 'skipped'

export interface WriterRun {
  id: number
  slot: string | null
  trigger: 'schedule' | 'manual'
  status: WriterRunStatus
  topicTitle: string
  articlePair: string | null
  issues: string[]
  error: string
  promptTokens: number
  completionTokens: number
  startedAt: string
  finishedAt: string | null
}

/** One public blog address, as search engines were told about it. */
export interface IndexedURL {
  url: string
  lang: 'vi' | 'en'
  articleId: string | null
  title: string
  live: boolean
  changedAt: string
  notifiedAt: string | null
  /** Google's verdict: PASS (indexed), NEUTRAL (not indexed), FAIL; '' unknown. */
  googleVerdict: string
  googleCoverage: string
  lastCrawl: string | null
  inspectedAt: string | null
  error: string
}

export interface IndexingChannel {
  name: 'sitemap' | 'indexnow' | 'inspect'
  configured: boolean
  last: { channel: string; ranAt: string; ok: boolean; count: number; error: string } | null
}

export interface IndexingState {
  origin: string
  keyLocation: string
  sitemap: string
  /** The Search Console property, '' when not set up. */
  site: string
  inspectedToday: number
  channels: IndexingChannel[]
  urls: IndexedURL[]
}

export interface WriterStatus {
  configured: boolean
  settings: WriterSettings
  runs: WriterRun[]
  nextSlot: string | null
  tokensToday: number
  dailyTokens: number
  publishedThisWeek: number
}

export interface Dialogue extends DialogueInput {
  id: string
  slug: string
  createdAt: string
  updatedAt: string
}

/** The file server videos are imported from, as `PUT /api/admin/import/settings`
 *  takes it. `secret` is the password or private key as typed; empty keeps the
 *  one saved. */
export interface ImportForm {
  protocol: 'sftp' | 'ftps'
  host: string
  port: number
  username: string
  secretKind: 'password' | 'key'
  secret: string
  tlsMode: 'explicit' | 'implicit'
  tlsSkipVerify: boolean
  /** SFTP: the fingerprint of the host key trusted, "SHA256:…". */
  hostKey: string
  inbox: string
  processing: string
  done: string
  failed: string
  defaultSeries: string
  pollSeconds: number
}

/** The settings as saved: the secret never comes back, only whether there is one. */
export type ImportSettings = Omit<ImportForm, 'secret'> & { hasSecret: boolean; updatedAt: string }

export type ImportStep = 'connect' | 'hostKey' | 'login' | 'inbox' | 'write'

/** What testing the connection found, a step at a time. */
export interface ImportReport {
  ok: boolean
  steps: { step: ImportStep; ok: boolean; problem?: string; detail?: string }[]
  /** An SFTP server's key, when it is not trusted yet. */
  hostKey?: string
  videos: number
  files: { path: string; series: string; bytes: number }[]
}

/** One person, as the console's list shows them. */
export interface Account {
  id: string
  email: string
  name: string
  isAdmin: boolean
  /** Made an admin in the console, as opposed to by ADMIN_EMAILS. */
  adminGranted: boolean
  /** In ADMIN_EMAILS: always an admin, and out of the console's reach. */
  owner: boolean
  suspendedAt: string | null
  createdAt: string
  lastSignedIn: string | null
  takes: number
  questions: number
}

export type AccountFilter = '' | 'admins' | 'suspended'

/** One day of the tutor's use, as `server/internal/store/tutorusage.go` counts it. */
export interface TutorDay {
  day: string
  questions: number
  learners: number
  failed: number
  promptTokens: number
  completionTokens: number
  /** Characters the cloud voice read: what it is paid by. */
  voiceChars: number
}

export interface TutorLearner {
  userId: string
  email: string
  name: string
  questions: number
  promptTokens: number
  completionTokens: number
  lastAsked: string
}

export interface TutorUsage {
  days: TutorDay[]
  learners: TutorLearner[]
  model: string
  limit: { questions: number; windowMinutes: number }
}

/** One day of who came: opened the app, learned something, signed up. */
export interface GrowthDay {
  day: string
  active: number
  learning: number
  signups: number
  /** Episodes put on the shelf that day. */
  published: number
}

/** How many of those who could have came back, and did. */
export interface Share {
  of: number
  did: number
}

/** The learners who joined in one week, and how many came back on day 1, in
 *  the second week, and in the week from day 30; null while too young to tell. */
export interface Cohort {
  week: string
  joined: number
  d1: Share | null
  d7: Share | null
  d30: Share | null
}

/** One part of the app over the period; every count but `uses` is of learners. */
export interface FeatureUse {
  key: string
  group: string
  /** do: something to do on its screen. view: opening it is using it.
   *  inline: done from other screens, with none of its own. */
  kind: 'do' | 'view' | 'inline'
  /** Who came to its screen, used or not; null when it has none. */
  opened: number | null
  users: number
  uses: number
  /** Who used it on two days or more. */
  returned: number
  /** Who used it in as many days before; null when that was not counted. */
  before: number | null
  /** The last day anybody used it, ever; '' for never. */
  lastDay: string
}

export interface FeatureReport {
  today: string
  days: number
  /** Learners who opened the app in the period. */
  active: number
  /** The first day opens were counted; '' when none has been yet. */
  since: string
  features: FeatureUse[]
}

export interface Growth {
  today: string
  dau: number
  wau: number
  mau: number
  learners: number
  days: GrowthDay[]
  cohorts: Cohort[]
  funnel: { joined: number; firstTake: number; returned: number; goal3: number }
  funnelDays: number
  push: {
    /** Learners with reminders on and a browser to send to. */
    subscribers: number
    kinds: { kind: 'goal' | 'streak' | 'new_episode' | 'rank' | 'medal' | 'achievement'; sent: number; opened: number }[]
    /** Learners who joined over a week ago, with reminders on and off, and
     *  how many were active in the last 7 days. */
    on: Share
    off: Share
  }
}

export const repository = {
  async me(): Promise<Profile | null> {
    const { user } = await api.get<{ user: Profile | null }>('/auth/me')
    return user
  },

  logout() {
    return api.send<void>('POST', '/auth/logout', {})
  },

  /** The clip manager, paged and searched on the server. There is no endpoint
   *  that hands out the whole library, and this screen is the reason there does
   *  not need to be one. */
  studioClips(query: string, limit: number, offset: number) {
    const params = new URLSearchParams({ q: query, limit: String(limit), offset: String(offset) })
    return api.get<StudioClips>(`/api/admin/clips?${params.toString()}`)
  },

  async nextClipNumber(playlist: string) {
    const { next } = await api.get<{ next: number }>(
      `/api/admin/clips/next-number?playlist=${encodeURIComponent(playlist)}`,
    )
    return next
  },

  createClips(clips: NewClipInput[]) {
    return api.send<Video[]>('POST', '/api/admin/clips', { clips })
  },

  async uploadClipAudio(clipId: string, audio: Blob) {
    await api.upload<{ ok: boolean }>('PUT', `/api/admin/clips/${clipId}/audio`, audio)
  },

  updateClip(clipId: string, patch: ClipPatch) {
    return api.send<Video>('PATCH', `/api/admin/clips/${clipId}`, patch)
  },

  deleteClip(clipId: string) {
    return api.del(`/api/admin/clips/${clipId}`)
  },

  /**
   * Announces a recording before sending it, and returns the id the clips will
   * reference.
   *
   * Two calls rather than one, and this is the reason: the row exists from here
   * on, so a transfer still running has something to show in the history and one
   * that dies leaves a reason behind instead of nothing at all.
   */
  async createUpload(file: File, seconds: number) {
    const { id } = await api.send<{ id: string }>('POST', '/api/admin/uploads', {
      name: file.name,
      contentType: file.type || 'application/octet-stream',
      bytes: file.size,
      seconds,
    })
    return id
  },

  /** Sends the recording itself. The server queues transcription once it lands. */
  async sendUpload(id: string, file: File) {
    await api.upload<{ ok: boolean }>('PUT', `/api/admin/uploads/${id}/file`, file)
  },

  /** The history: every recording sent, newest first, with how far each has got. */
  uploads(query: string, state: string, limit: number, offset: number) {
    const params = new URLSearchParams({
      q: query,
      state,
      limit: String(limit),
      offset: String(offset),
    })
    return api.get<UploadPage>(`/api/admin/uploads?${params.toString()}`)
  },

  upload(id: string) {
    return api.get<{ upload: Upload; clips: Video[] }>(`/api/admin/uploads/${id}`)
  },

  banners() {
    return api.get<Banner[]>('/api/admin/banners')
  },

  createBanner(input: BannerInput) {
    return api.send<Banner>('POST', '/api/admin/banners', input)
  },

  updateBanner(id: string, input: BannerInput) {
    return api.send<Banner>('PUT', `/api/admin/banners/${id}`, input)
  },

  deleteBanner(id: string) {
    return api.del(`/api/admin/banners/${id}`)
  },

  /** Sets a banner's picture, replacing any it had. PNG, JPEG or WebP, 3 MB. */
  bannerImage(id: string, image: File) {
    return api.upload<Banner>('PUT', `/api/admin/banners/${id}/image`, image)
  },

  removeBannerImage(id: string) {
    return api.del(`/api/admin/banners/${id}/image`)
  },

  articles() {
    return api.get<Article[]>('/api/admin/articles')
  },

  createArticle(input: ArticleInput) {
    return api.send<Article>('POST', '/api/admin/articles', input)
  },

  updateArticle(id: string, input: ArticleInput) {
    return api.send<Article>('PUT', `/api/admin/articles/${id}`, input)
  },

  publishArticle(id: string) {
    return api.send<Article>('POST', `/api/admin/articles/${id}/publish`, {})
  },

  unpublishArticle(id: string) {
    return api.send<Article>('POST', `/api/admin/articles/${id}/unpublish`, {})
  },

  deleteArticle(id: string) {
    return api.del(`/api/admin/articles/${id}`)
  },

  /** Whether the public site serves the blog: its web server has to pass
   *  /blog on to the API. */
  blogSite() {
    return api.get<BlogSite>('/api/admin/articles/site')
  },

  previewArticle(bodyMd: string) {
    return api.send<{ html: string }>('POST', '/api/admin/articles/preview', { bodyMd })
  },

  questionTopics(lang: ArticleLang | '', state: TopicState | '', page = 1) {
    const q = new URLSearchParams({ lang, state, page: String(page) })
    return api.get<{ topics: QuestionTopic[]; more: boolean }>(`/api/admin/questions/topics?${q}`)
  },

  setTopicState(id: string, state: TopicState, articlePair?: string) {
    return api.send<QuestionTopic>('PATCH', `/api/admin/questions/topics/${id}`, { state, articlePair: articlePair ?? null })
  },

  addQuestions(lang: ArticleLang | '', text: string) {
    return api.send<{ added: number }>('POST', '/api/admin/questions/manual', { lang, text })
  },

  questionSources() {
    return api.get<QuestionSourceStatus[]>('/api/admin/questions/sources')
  },

  gatherQuestions() {
    return api.send<QuestionRun[]>('POST', '/api/admin/questions/gather', {})
  },

  writer() {
    return api.get<WriterStatus>('/api/admin/writer')
  },

  saveWriterSettings(settings: WriterSettings) {
    return api.send<WriterSettings>('PUT', '/api/admin/writer/settings', settings)
  },

  runWriter() {
    return api.send<{ started: boolean }>('POST', '/api/admin/writer/run', {})
  },

  indexing() {
    return api.get<IndexingState>('/api/admin/indexing')
  },

  /** Tells search engines now: what changed, or every live address again. */
  submitIndexing(all: boolean) {
    return api.send<{ pending: number; notified: number; inspected: number }>('POST', '/api/admin/indexing/submit', { all })
  },

  inspectURL(url: string) {
    return api.send<IndexedURL>('POST', '/api/admin/indexing/inspect', { url })
  },

  dialogues() {
    return api.get<Dialogue[]>('/api/admin/dialogues')
  },

  createDialogue(input: DialogueInput) {
    return api.send<Dialogue>('POST', '/api/admin/dialogues', input)
  },

  updateDialogue(id: string, input: DialogueInput) {
    return api.send<Dialogue>('PUT', `/api/admin/dialogues/${id}`, input)
  },

  deleteDialogue(id: string) {
    return api.del(`/api/admin/dialogues/${id}`)
  },

  /** A first draft by the tutor, for a situation, to edit; nothing is kept. */
  draftDialogue(situation: string, level: DialogueLevel) {
    return api.send<DialogueInput>('POST', '/api/admin/dialogues/draft', { situation, level })
  },

  importSettings() {
    return api.get<ImportSettings | null>('/api/admin/import/settings')
  },

  saveImportSettings(form: ImportForm) {
    return api.send<ImportSettings>('PUT', '/api/admin/import/settings', form)
  },

  /** Tries the form as it is, saved or not. */
  testImport(form: ImportForm) {
    return api.send<ImportReport>('POST', '/api/admin/import/test', form)
  },

  /** Everybody who has signed in, newest first, a page at a time. */
  accounts(query: string, filter: AccountFilter, limit: number, offset: number) {
    const params = new URLSearchParams({ q: query, filter, limit: String(limit), offset: String(offset) })
    return api.get<{ users: Account[]; total: number }>(`/api/admin/users?${params.toString()}`)
  },

  /** Gives or takes admin rights, or suspends or restores an account. */
  setAccess(id: string, change: { admin?: boolean; suspended?: boolean }) {
    return api.send<Account>('PATCH', `/api/admin/users/${id}`, change)
  },

  /** Who came and who came back over the last `days` days. */
  features(days: number) {
    return api.get<FeatureReport>(`/api/admin/features?days=${days}`)
  },

  growth(days: number) {
    return api.get<Growth>(`/api/admin/growth?days=${days}`)
  },

  /** What the tutor has cost over the last `days` days: by day and by learner. */
  tutorUsage(days: number) {
    return api.get<TutorUsage>(`/api/admin/tutor/usage?days=${days}`)
  },

  /** Puts the work that gave up back on the queue. Answers with how much, so
   *  "nothing to retry" can be said rather than implied. */
  retryUpload(id: string) {
    return api.send<{ transcribe: number; cuts: number }>(
      'POST',
      `/api/admin/uploads/${id}/retry`,
      {},
    )
  },

  /** Cuts a recording from the file server into a clip per line and publishes
   *  them, as the importer would. Answers with how many. */
  autocutUpload(id: string) {
    return api.send<{ clips: number; whole?: boolean }>('POST', `/api/admin/uploads/${id}/autocut`, {})
  },

  /** The words Whisper found in a recording, or word that they are still coming. */
  sourceTranscript(sourceId: string) {
    return api.get<Transcript>(`/api/admin/uploads/${sourceId}/transcript`)
  },

  /** Which workers are running, from their heartbeats, and which code every
   *  part runs. */
  async services(): Promise<Services> {
    const services = await api.get<Partial<Services>>('/api/admin/services')
    return { ...services, api: services.api ?? null }
  },


  listPlaylists() {
    return api.get<Playlist[]>('/api/playlists')
  },

  playlist(slug: string) {
    return api.get<PlaylistPage>(`/api/playlists/${encodeURIComponent(slug)}`)
  },

  /** One episode and its clips, in the order they were spoken — what the
   *  learner app's episode screen shows. */
  episode(id: string) {
    return api.get<{ episode: Episode; clips: Video[]; playlist: Playlist | null }>(
      `/api/episodes/${id}`,
    )
  },

  /** A signed URL for a clip's sound, or null when it has none. */
  clipAudio(id: string) {
    return api.get<{ url: string | null }>(`/api/clips/${id}/audio`)
  },

  /** A signed URL for a clip's picture, or null when it has none yet. */
  clipVideo(id: string) {
    return api.get<{ url: string | null }>(`/api/clips/${id}/video`)
  },

  updatePlaylist(id: string, patch: PlaylistPatch) {
    return api.send<Playlist>('PATCH', `/api/admin/playlists/${id}`, patch)
  },

  deletePlaylist(id: string) {
    return api.del(`/api/admin/playlists/${id}`)
  },

  /** Sets a series' cover, replacing any it had. PNG, JPEG or WebP, 3 MB. */
  playlistCover(id: string, image: File) {
    return api.upload<Playlist>('PUT', `/api/admin/playlists/${id}/cover`, image)
  },

  /** Takes the uploaded cover away; the series borrows its first clip's still again. */
  removePlaylistCover(id: string) {
    return api.del(`/api/admin/playlists/${id}/cover`)
  },

  /** Every shelf of the library, empty ones too, with the series on each. */
  sections() {
    return api.get<Section[]>('/api/admin/sections')
  },

  createSection(input: SectionPatch & { title: string }) {
    return api.send<Section>('POST', '/api/admin/sections', input)
  },

  updateSection(id: string, patch: SectionPatch) {
    return api.send<Section>('PATCH', `/api/admin/sections/${id}`, patch)
  },

  deleteSection(id: string) {
    return api.del(`/api/admin/sections/${id}`)
  },

  /** Replaces what is on a shelf with these series, in this order. */
  setSectionSeries(id: string, playlistIds: string[]) {
    return api.send<Section>('PUT', `/api/admin/sections/${id}/series`, { playlistIds })
  },

  updateEpisode(id: string, patch: EpisodePatch) {
    return api.send<Episode>('PATCH', `/api/admin/episodes/${id}`, patch)
  },

  deleteEpisode(id: string) {
    return api.del(`/api/admin/episodes/${id}`)
  },
}

export { ApiError }

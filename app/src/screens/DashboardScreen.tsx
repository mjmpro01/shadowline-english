import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { firstToPractise } from '../lib/clips'
import { useRemote } from '../lib/remote'
import { repository, type LearningPath, type Today } from '../repository'
import { useT } from '../i18n'
import { PathHome, StagePreview } from '../components/PathHome'
import { LevelPicker } from '../components/PathParts'
import { currentStage } from '../lib/path'
import { Banners } from '../components/Banners'
import { ClipFace } from '../components/ClipFace'
import { Icon } from '../components/Icon'
import { ListenAgain } from '../components/ListenAgain'
import { TodayCard } from '../components/TodayCard'
import { LeaderboardSection } from '../components/Leaderboard'
import { ContinueCard, NewEpisodesRow } from '../components/KeepGoing'
import { statsFor } from '../lib/leaderboard'
import { colorFor } from '../lib/score'
import { clock } from '../lib/time'
import { useApp } from '../store/context'
import '../styles/dashboard.css'

/** The path's own art: stage landscapes, the knight, the exam chest. */
const ART = '/path'
const STAGES = ['zero', 'a1', 'a2', 'b1', 'b2', 'hero']

export function DashboardScreen() {
  const { data, leaderboard } = useApp()
  const navigate = useNavigate()

  const mine = statsFor(data.takes)
  const t = useT()
  // An admin picks these, so there are a handful of them and they have an
  // endpoint of their own. The app used to filter them out of every clip in
  // the library, which is why it was being sent every clip.
  const remote = useRemote('', () => repository.featuredClips())
  const featured = remote.state === 'ready' ? remote.value : []

  // Asked again whenever the takes change, so a take recorded and come back
  // from shows in the ring. Kept here as well as in the card: the streak tile
  // reads it, and the server's streak is the one that counts the Vietnam day
  // every other daily thing counts in.
  const todayKey = String(data.takes.length)
  const todayRemote = useRemote(todayKey, () => repository.today())
  // A goal chosen on the card answers with the day after it; that answer
  // stands until the takes change and the day is asked for again.
  const [chosen, setChosen] = useState<{ key: string; today: Today } | null>(null)
  const today =
    chosen?.key === todayKey ? chosen.today : todayRemote.state === 'ready' ? todayRemote.value : null
  const setToday = (next: Today) => setChosen({ key: todayKey, today: next })
  const streak = today?.streak.count ?? mine.streak
  // Where the learner left off, asked again when the takes change: a take may
  // have finished the episode, or moved the next line on.
  const cont = useRemote(todayKey, () => repository.continueWatching())
  const weekly = useRemote(todayKey, () => repository.weeklyLeaderboard())

  // The clip and the path load independently. A learner who has not picked
  // a level should still land directly on their unfinished episode.
  const pathRemote = useRemote('path', () => repository.path())
  const [chosenPath, setChosenPath] = useState<LearningPath | null>(null)
  const path = chosenPath ?? (pathRemote.state === 'ready' ? pathRemote.value : null)
  const stage = path?.start ? currentStage(path.stages) : undefined
  const episode = cont.state === 'ready' ? cont.value : null
  const firstVisit = data.takes.length === 0
  const hero = useRef<HTMLDivElement>(null)
  const stageDetails = useRef<HTMLDivElement>(null)
  const onChosen = (selected: LearningPath) => {
    setChosenPath(selected)
    // The picker can be below the fold on a phone. Move focus back to the
    // new step, not to the content that moved into the picker's place.
    requestAnimationFrame(() => {
      const panel = selected.next ? hero.current : stageDetails.current
      panel?.querySelector<HTMLElement>('.btn-primary, a')?.focus({ preventScroll: true })
      panel?.scrollIntoView({ block: 'nearest' })
    })
  }

  const startFirst = async () => {
    // A tap before the initial request finished should still open a clip.
    const clips = remote.state === 'ready' ? remote.value : await repository.featuredClips().catch(() => [])
    const first = firstToPractise(clips)
    navigate(first ? `/library/${first.id}/practice` : '/library')
  }

  const summary = [
    { label: t('dash.clipsPractised'), value: new Set(data.takes.map((take) => take.videoId)).size, icon: 'library' as const },
    { label: t('dash.takesRecorded'), value: mine.takes, icon: 'mic' as const },
    {
      label: t('dash.averageScore'),
      value: mine.averageScore ?? '—',
      color: mine.averageScore ? colorFor(mine.averageScore) : undefined,
      icon: 'trophy' as const,
    },
    { label: t('dash.dayStreak'), value: streak, icon: 'flame' as const, lit: today ? today.streak.today : streak > 0 },
  ]

  // Show the path only when it really has a step, or there is no other
  // practice to resume. A stage still being written should not block a clip.
  const showPath = Boolean(path?.start && (path.next || (!episode && !firstVisit && !today?.nextClip)))
  const scene = showPath && stage && STAGES.includes(stage.id) ? stage.id : 'zero'
  const clip = today?.nextClip
  const first = <FirstSteps onStart={startFirst} placement={Boolean(path && !path.start)} />

  return (
    <div className="dashboard">
      <div className="dash-section-head dash-heading">
        <h1>{t('dash.title')}</h1>
        {firstVisit ? (
          <button type="button" className="dash-link" onClick={() => navigate('/guide')}>
            <Icon name="circle-help" size={17} /> {t('dash.firstGuide')}
          </button>
        ) : (
          <Link className="dash-link" to="/progress">
            <Icon name="chart-line" size={17} /> {t('nav.progress')}
          </Link>
        )}
      </div>

      <div className="dash-hero" ref={hero}>
        <img className="dash-landscape" src={`${ART}/banner-${scene}.webp`} alt="" />
        <img className="dash-guide" src={`${ART}/knight-hello.webp`} alt="" />
        {showPath && path ? (
          <PathHome path={path} />
        ) : episode ? (
          <ContinueCard cont={episode} />
        ) : firstVisit ? (
          first
        ) : cont.state === 'loading' || pathRemote.state === 'loading' || todayRemote.state === 'loading' ? (
          <div role="status">{t('common.loading')}</div>
        ) : (
          <section className="dash-lesson" aria-labelledby="suggested-clip">
            <span className="card-kicker"><Icon name="mic" size={16} /> {t('nav.library')}</span>
            <h2 id="suggested-clip" className="clamp-2">{clip?.title || t('dash.firstTitle')}</h2>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate(clip ? `/library/${clip.id}/practice` : '/library')}
            >
              <Icon name="play" size={16} />
              {clip ? t('library.practice') : t('dash.firstBrowse')}
            </button>
          </section>
        )}
      </div>

      <PracticeModes />

      {today && (!firstVisit || today.points > 0) && <TodayCard today={today} onChange={setToday} />}

      {showPath && episode && <ContinueCard cont={episode} />}
      {firstVisit && (showPath || episode) && <div className="card dash-extra">{first}</div>}

      <ListenAgain />
      <Banners placement="dashboard" />

      {path && !path.start && (
        <div className="dash-levels">
          <LevelPicker path={path} onChosen={onChosen} />
          <Link className="dash-link" to="/path">
            {t('path.seeAll')} <Icon name="chevron-right" size={16} />
          </Link>
        </div>
      )}
      {stage && <div ref={stageDetails}><StagePreview stage={stage} /></div>}

      <NewEpisodesRow />

      {!firstVisit && (
        <div className="grid-scores">
          {summary.map((stat) => (
            <div className="card elev-sm gap-1 stat-tile" data-lit={stat.lit ? '' : undefined} key={stat.label}>
              <div className="stat-tile-icon">
                <Icon name={stat.icon} size={16} />
              </div>
              <div className="mono stat-tile-value" style={{ color: stat.color }}>
                {stat.value}
              </div>
              <div className="card-kicker">{stat.label}</div>
            </div>
          ))}
        </div>
      )}

      {featured.length > 0 && (
        <section aria-labelledby="dash-featured">
          <h2 id="dash-featured">{t('dash.featured')}</h2>
          <div className="grid-cards">
            {featured.map((video) => (
              <div className="card elev-sm" key={video.id} style={{ padding: 'var(--space-2)' }}>
                <button
                  type="button"
                  className="link-button thumb"
                  onClick={() => navigate(`/library/${video.id}`)}
                  aria-label={t('dash.openClip', video.title)}
                >
                  <ClipFace
                    id={video.id}
                    posterUrl={video.posterUrl}
                    line={video.captions[0]?.text ?? ''}
                    categories={video.categories}
                  />
                  <span className="tag tag-neutral thumb-tag">{clock(video.durationSeconds)}</span>
                </button>
                <div className="card-title clamp-2" style={{ fontSize: 15, marginTop: 'var(--space-2)' }}>
                  {video.title}
                </div>
                {/* Never the same thing twice, exactly as on the library card:
                    a clip with no still says its line on the tile above, so
                    this carries the playlist; one with a still has nowhere else
                    to put the line, so it comes back here. An unnamed clip is
                    called "Clip 3", which says where it is and nothing about
                    what is said in it, so one of the two always has to be the
                    line. */}
                <div className="card-meta clamp-2">
                  {(video.posterUrl ? video.captions[0]?.text : video.playlist) ||
                    video.playlist ||
                    video.source}
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  // Pinned to the bottom, so a row of cards has a row of
                  // buttons rather than a ragged edge wherever a title wraps.
                  style={{ marginTop: 'auto' }}
                  data-tour="practice-clip"
                  onClick={() => navigate(`/library/${video.id}/practice`)}
                >
                  <Icon name="mic" size={14} />
                  {t('library.practice')}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <LeaderboardSection allTime={leaderboard} weekly={weekly.state === 'ready' ? weekly.value : null} />
      <Link to="/arena" className="dash-arena">
        <img src={`${ART}/chest-closed.webp`} width={56} height={56} loading="lazy" alt="" />
        <span>
          <strong>{t('nav.arena')}</strong>
          <span className="card-meta">{t('arena.subtitle')}</span>
        </span>
        <Icon name="chevron-right" size={20} />
      </Link>
    </div>
  )
}

function FirstSteps({ onStart, placement }: { onStart: () => Promise<void>; placement: boolean }) {
  const t = useT()
  return (
    <section className="dash-lesson" aria-labelledby="first-steps-title">
      <h2 id="first-steps-title">{t('dash.firstTitle')}</h2>
      <p>{t('dash.firstBody')}</p>
      <div className="row gap-2 wrap">
        <button type="button" className="btn btn-primary" data-tour="first-line" onClick={() => void onStart()}>
          <Icon name="mic" size={18} />
          {t('dash.firstStart')}
        </button>
        {placement && (
          <Link to="/path/placement" className="btn btn-secondary">
            {t('path.place.short')}
          </Link>
        )}
      </div>
    </section>
  )
}

function PracticeModes() {
  const t = useT()
  const navigate = useNavigate()
  const modes = [
    { to: '/library', label: t('nav.library'), art: 'listen' },
    { to: '/dictation', label: t('nav.dictation'), art: 'write' },
    { to: '/dialogues', label: t('nav.dialogues'), art: 'tip' },
    { to: '/vocabulary', label: t('nav.vocabulary'), art: 'words' },
  ]
  return (
    <section aria-labelledby="dash-modes">
      <div className="dash-section-head">
        <h2 id="dash-modes">{t('nav.train')}</h2>
        <button type="button" className="dash-link" onClick={() => navigate('/library')}>
          {t('dash.firstBrowse')} <Icon name="chevron-right" size={16} />
        </button>
      </div>
      <div className="dash-modes">
        {modes.map(({ to, label, art }) => (
          <button key={to} type="button" className="dash-mode" data-art={art} onClick={() => navigate(to)}>
            <img src={`${ART}/knight-${art}.webp`} alt="" width={55} height={66} />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </section>
  )
}

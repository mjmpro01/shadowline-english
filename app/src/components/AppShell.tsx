import { useState } from 'react'
import { Link, Outlet, matchPath, useLocation, useNavigate } from 'react-router-dom'
import { useT } from '../i18n'
import type { MessageKey } from '../i18n/en'
import { useApp } from '../store/context'
import { AchievementCelebration } from './AchievementCelebration'
import { useArenaWaiting } from '../lib/arenaDot'
import { useCountOpens } from '../lib/features'
import { Icon, type IconName } from './Icon'
import { TutorChat } from './TutorChat'
import { TourProvider } from '../tour/TourProvider'
import '../styles/learning-nav.css'

interface Tab {
  to: string
  label: MessageKey
  icon: IconName
  short?: MessageKey
}

const PATH: Tab = { to: '/dashboard', label: 'nav.dashboard', icon: 'map', short: 'nav.tab.dashboard' }
const LIBRARY: Tab = { to: '/library', label: 'nav.library', icon: 'book-open', short: 'nav.tab.library' }
const WORDS: Tab = { to: '/vocabulary', label: 'nav.vocabulary', icon: 'message-square', short: 'nav.tab.vocabulary' }
const TRAIN: Tab = { to: '/train', label: 'nav.train', icon: 'dumbbell', short: 'nav.tab.train' }
const GAMES: Tab = { to: '/games', label: 'nav.games', icon: 'gamepad' }
const ARENA: Tab = { to: '/arena', label: 'nav.arena', icon: 'sword', short: 'nav.tab.arena' }
const TOEIC: Tab = { to: '/toeic', label: 'nav.toeic', icon: 'notebook-pen', short: 'nav.tab.toeic' }
const PROFILE: Tab = { to: '/profile', label: 'nav.profile', icon: 'user-round' }

// Keep the study destinations together, before games and account links.
const DESKTOP_TABS: Tab[] = [
  PATH,
  LIBRARY,
  { to: '/dictation', label: 'nav.dictation', icon: 'square-pen' },
  { to: '/dialogues', label: 'nav.dialogues', icon: 'messages-square' },
  WORDS,
  TOEIC,
  { to: '/progress', label: 'nav.progress', icon: 'chart-line' },
  GAMES,
  ARENA,
  { to: '/guide', label: 'nav.guide', icon: 'circle-help' },
  { to: '/blog', label: 'nav.blog', icon: 'newspaper' },
  PROFILE,
]

// Practice opens Dictation, Dialogues and the games. TOEIC opens its words, speaking,
// writing and every test. The other desk-only links live under Profile on a phone.
const PHONE_TABS = [PATH, LIBRARY, TRAIN, WORDS, TOEIC, ARENA, PROFILE]

const STUDY_ROUTES = [
  '/path/placement',
  '/review',
  '/tests/:id',
  '/path/lesson/:id',
  '/path/exam/:stage',
  '/library/:videoId/practice',
  '/library/:videoId/dub',
  '/dictation/e/:episodeId/:clipId',
  '/dialogues/roleplay/:id',
  '/dialogues/:ref',
  '/writing/new/:task',
  '/speaking/new/:task',
  '/mocks/new/:paper',
  '/toeic/practice/:part',
  '/mocks/:id',
  '/vocabulary/practice',
  '/vocabulary/today/dictation',
  '/games/:game',
  '/games/detective/:id',
  '/games/escape/:id',
  '/games/look/:id',
  '/arena/duel',
]

export function AppShell() {
  const t = useT()
  const [collapsed, setCollapsed] = useState(false)
  const { logout } = useApp()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const arenaWaiting = useArenaWaiting()
  useCountOpens()
  // Three named pages share the shape of a dialogue or a game but are browse screens.
  const studying = !matchPath('/dialogues/roleplay', pathname)
    && !matchPath('/dialogues/phrasebook', pathname)
    && !matchPath('/games/detective', pathname)
    && !matchPath('/games/escape', pathname)
    && !matchPath('/games/look', pathname)
    && STUDY_ROUTES.some((pattern) => matchPath(pattern, pathname))
  const section = '/' + pathname.split('/')[1].toLowerCase()
  const toeic = ['/tests', '/mocks', '/speaking', '/writing'].includes(section) || !!matchPath('/vocabulary/toeic/*', pathname)
  const active = toeic ? TOEIC.to : section === '/path' ? PATH.to : section === '/achievements' ? PROFILE.to : section
  const training = active === '/dictation' || active === '/dialogues' || active === GAMES.to
  const phoneActive = training ? TRAIN.to : PHONE_TABS.find((tab) => tab.to === active)?.to ?? PROFILE.to

  const signOut = () => {
    void logout()
    navigate('/login', { replace: true })
  }

  const tabIcon = (tab: Tab) => (
    <span className="learn-icon">
      <Icon name={tab.icon} size={21} />
      {tab === ARENA && arenaWaiting > 0 && (
        <span className="nav-dot" role="img" aria-label={t('arena.daily.waiting', arenaWaiting)} />
      )}
    </span>
  )

  return (
    <TourProvider>
      <div className="app learn-shell" data-study={studying}>
        {/* Focus rather than follow, which would add #content to the address. */}
        <a
          className="skip-link"
          href="#content"
          onClick={(e) => {
            e.preventDefault()
            document.getElementById('content')?.focus()
          }}
        >
          {t('nav.skip')}
        </a>
        <nav className="sidebar" data-collapsed={collapsed} aria-label={t('nav.main')}>
          <div className="learn-brand">
            <img src="/mascot/hero-head.webp" width="38" height="38" alt="" />
            {!collapsed && <span>Shadowline</span>}
          </div>

          <ul className="learn-links">
            {DESKTOP_TABS.map((tab) => (
              <li key={tab.to} className={tab === GAMES ? 'learn-more' : undefined}>
                <Link
                  to={tab.to}
                  className="menu-plank"
                  title={t(tab.label)}
                  data-tour={`nav${tab.to}`}
                  aria-current={active === tab.to ? 'page' : undefined}
                >
                  {tabIcon(tab)}
                  <span className="menu-plank-label">
                    {t(tab.label)}
                    {active === tab.to && !collapsed && (
                      <span className="learn-here" aria-hidden="true">{t('nav.here')}</span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          <div className="learn-actions">
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              title={collapsed ? t('nav.expand') : t('nav.collapse')}
              aria-label={collapsed ? t('nav.expand') : t('nav.collapse')}
            >
              <Icon name={collapsed ? 'chevrons-right' : 'chevrons-left'} size={19} />
              {!collapsed && t('nav.collapseShort')}
            </button>
            <button type="button" onClick={signOut} title={t('nav.logout')} aria-label={t('nav.logout')}>
              <Icon name="log-out" size={18} />
              {!collapsed && t('nav.logout')}
            </button>
          </div>
        </nav>

        <main className="app-content" id="content" tabIndex={-1}>
          <Outlet />
        </main>

        {/* Keep the tutor mounted between a line and its analysis. */}
        <TutorChat />
        <AchievementCelebration />

        <nav className="tabbar" aria-label={t('nav.main')}>
          {PHONE_TABS.map((tab) => (
            <Link
              key={tab.to}
              to={tab.to}
              className="tabbar-link"
              data-tour={`nav${tab.to}`}
              title={t(tab.label)}
              aria-current={phoneActive === tab.to ? 'page' : undefined}
            >
              {tabIcon(tab)}
              <span className="tabbar-label">{t(tab.short ?? tab.label)}</span>
            </Link>
          ))}
        </nav>
      </div>
    </TourProvider>
  )
}

import { useState } from 'react'
import { Link, NavLink, Outlet, matchPath, useLocation, useNavigate } from 'react-router-dom'
import { useT } from '../i18n'
import type { MessageKey } from '../i18n/en'
import { useApp } from '../store/context'
import { AchievementCelebration } from './AchievementCelebration'
import { ArenaLanding } from './ArenaLanding'
import { useArenaWaiting } from '../lib/arenaDot'
import { Icon, type IconName } from './Icon'
import { TutorChat } from './TutorChat'
import { TourProvider } from '../tour/TourProvider'

/** Labels are keys, not words: the tabs are defined once at module scope and
 *  the language is only known inside a component. */
interface Tab {
  to: string
  label: MessageKey
  icon: IconName
  /** What the phone's tab bar says instead, where a long word does not fit. */
  short?: MessageKey
}

const TABS: Tab[] = [
  { to: '/dashboard', label: 'nav.dashboard', icon: 'house-plus', short: 'nav.tab.dashboard' },
  { to: '/library', label: 'nav.library', icon: 'book-open', short: 'nav.tab.library' },
  { to: '/dictation', label: 'nav.dictation', icon: 'square-pen', short: 'nav.tab.dictation' },
  { to: '/dialogues', label: 'nav.dialogues', icon: 'messages-square' },
  { to: '/arena', label: 'nav.arena', icon: 'sword' },
  { to: '/vocabulary', label: 'nav.vocabulary', icon: 'message-square', short: 'nav.tab.vocabulary' },
  { to: '/progress', label: 'nav.progress', icon: 'chart-line' },
]

/** One tab on a phone for both kinds of practice, opening onto a choice of
 *  them, and lit inside either. */
const TRAIN: Tab = { to: '/train', label: 'nav.train', icon: 'dumbbell', short: 'nav.tab.train' }
const TRAINING = ['/train', '/dictation/*', '/dialogues/*']

/** The phone's tab bar holds six, so Progress stays in the side menu and is
 *  reached from Profile there, and the two kinds of practice share a tab. */
const PHONE_TABS = TABS.flatMap((tab) =>
  tab.to === '/progress' || tab.to === '/dialogues' ? [] : tab.to === '/dictation' ? [TRAIN] : [tab],
)

/** In the side menu, where there is room for another plank; the tab bar on a
 *  phone is full, so there the guide is reached from the dashboard's first
 *  steps and from Profile. */
const GUIDE: Tab = {
  to: '/guide',
  label: 'nav.guide',
  icon: 'circle-help',
}

/** Beside the guide, for the same reason: on a phone it is reached from
 *  Profile. */
const BLOG: Tab = {
  to: '/blog',
  label: 'nav.blog',
  icon: 'newspaper',
}

const PROFILE: Tab = {
  to: '/profile',
  label: 'nav.profile',
  icon: 'user-round',
}

/**
 * How far each plank hangs off true, in order.
 *
 * Straight from the design, where no two planks are level: a rope ladder nailed
 * up by hand does not come out square, and six identical rectangles would read
 * as a list of buttons with wood printed on them.
 *
 * There is no plank for the admin console. It is a separate build at /admin/
 * that its few users open by address; the learner's menu is for learning.
 */
const TILTS = ['-1.2deg', '1deg', '-0.8deg', '1.3deg', '-1deg', '0.7deg', '-0.6deg', '1.1deg', '-0.9deg', '0.8deg']

export function AppShell() {
  const t = useT()
  const [collapsed, setCollapsed] = useState(false)
  const { logout } = useApp()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const training = TRAINING.some((pattern) => matchPath(pattern, pathname))

  const signOut = () => {
    void logout()
    navigate('/login', { replace: true })
  }

  const items = [...TABS, GUIDE, BLOG, PROFILE]
  // The Arena's daily rewards waiting: a dot on its entry.
  const arenaWaiting = useArenaWaiting()
  const dot = (to: string) =>
    to === '/arena' && arenaWaiting > 0 ? (
      <span className="nav-dot" role="img" aria-label={t('arena.daily.waiting', arenaWaiting)} />
    ) : null

  return (
    <TourProvider>
      <ArenaLanding />
      <div className="app">
        {/* First in the tab order, shown only when focused: without it every
            screen starts with its menu's stops before its own content. Focus
            rather than follow, which would add #content to the address. */}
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
          {/* The forest, the tree it is nailed to, and the two ropes the planks
              hang from. All of it decoration — a screen reader hears a list of
              links and nothing about a tree. */}
          <div className="menu-scene" aria-hidden="true">
            <span className="menu-forest" />
            <span className="menu-trunk" />
            <span className="menu-rings" />
            <span className="menu-rope menu-rope-left" />
            <span className="menu-rope menu-rope-right" />
            <span className="menu-firefly menu-firefly-high" />
            <span className="menu-firefly menu-firefly-low" />
          </div>

          <div className="menu-sign">
            <span className="menu-sign-title">{collapsed ? 'SL' : 'SHADOWLINE'}</span>
            <span className="menu-sign-tagline">{collapsed ? t('nav.quest') : t('nav.tagline')}</span>
          </div>

          <ul className="menu-planks">
            {items.map((tab, i) => (
              <li key={tab.to} style={{ '--tilt': TILTS[i % TILTS.length] } as React.CSSProperties}>
                <NavLink to={tab.to} className="menu-plank" title={t(tab.label)} data-tour={`nav${tab.to}`}>
                  <span className="menu-nail" />
                  <Icon name={tab.icon} size={26} />
                  {dot(tab.to)}
                  {/* The badge lives inside the label rather than beside it,
                      because collapsed the label becomes a sign that swings out
                      and the badge has to swing out with it. */}
                  <span className="menu-plank-label">
                    <span className="menu-plank-text">{t(tab.label)}</span>
                    <span className="menu-badge">{t('nav.here')}</span>
                  </span>
                </NavLink>
              </li>
            ))}
          </ul>

          <div className="menu-actions">
            <button
              type="button"
              className="menu-key"
              onClick={() => setCollapsed((v) => !v)}
              title={collapsed ? t('nav.expand') : t('nav.collapse')}
            >
              <Icon name={collapsed ? 'chevrons-right' : 'chevrons-left'} size={20} />
              <span className="menu-key-label">{t('nav.collapseShort')}</span>
            </button>
            <button type="button" className="menu-key" onClick={signOut} title={t('nav.logout')}>
              <Icon name="log-out" size={20} />
              <span className="menu-key-label">{t('nav.logout')}</span>
            </button>
          </div>
        </nav>

        <main className="app-content" id="content" tabIndex={-1}>
          <Outlet />
        </main>

        {/* In the shell rather than on a screen, so the conversation survives
            moving from a line to its analysis and back. */}
        <TutorChat />

        <AchievementCelebration />

        <nav className="tabbar" aria-label={t('nav.main')}>
          {[...PHONE_TABS, PROFILE].map((tab) =>
            tab === TRAIN ? (
              <Link
                key={tab.to}
                to={tab.to}
                className="tabbar-link"
                data-tour={`nav${tab.to}`}
                title={t(tab.label)}
                aria-current={training ? 'page' : undefined}
              >
                <Icon name={tab.icon} size={19} />
                <span className="tabbar-label">{t(tab.short ?? tab.label)}</span>
              </Link>
            ) : (
            <NavLink
              key={tab.to}
              to={tab.to}
              className="tabbar-link"
              data-tour={`nav${tab.to}`}
              title={t(tab.label)}
            >
              <Icon name={tab.icon} size={19} />
              {dot(tab.to)}
              <span className="tabbar-label">{t(tab.short ?? tab.label)}</span>
            </NavLink>
            ),
          )}
        </nav>
      </div>
    </TourProvider>
  )
}

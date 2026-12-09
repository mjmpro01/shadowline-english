import { useEffect, type CSSProperties } from 'react'
import { useI18n } from '../i18n'
import type { Character } from '../repository'
import { FighterSprite } from './FighterSprite'

/** How long the cut-in holds the screen. */
export const CUT_IN_MS = 1700

/**
 * The ultimate's moment: the screen darkens, a band in the skill's colour
 * sweeps across with the character close up and the move's name, then a white
 * flash, and the blow itself plays on the stage. It never takes a tap: it
 * goes by itself.
 */
export function UltimateCutIn({
  character,
  colour,
  onDone,
}: {
  character: Character
  colour: string
  onDone: () => void
}) {
  const { t, locale } = useI18n()
  const lang = locale === 'vi' ? 'vi' : 'en'
  useEffect(() => {
    const timer = window.setTimeout(onDone, CUT_IN_MS)
    return () => window.clearTimeout(timer)
  }, [onDone])
  const name = character.skill.name[lang]
  // Close up: as big as the band allows on a phone.
  const size = typeof window !== 'undefined' && window.innerWidth < 640 ? 200 : 360
  return (
    <div
      className="ultimate"
      data-testid="ultimate"
      role="img"
      aria-label={`${name} — ${t('arena.duel.ultimateBanner')}`}
      style={{ '--ult': colour } as CSSProperties}
    >
      <div className="ultimate-band">
        <div className="ultimate-face">
          <FighterSprite character={character} animation="special" skill={character.skill.kind} size={size} />
        </div>
        <div className="ultimate-words">
          <strong className="ultimate-name">{name}</strong>
          <span className="ultimate-tag">{t('arena.duel.ultimateBanner')}</span>
        </div>
      </div>
      <span className="ultimate-flash" />
    </div>
  )
}

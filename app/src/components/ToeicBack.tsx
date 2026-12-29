import { Link } from 'react-router-dom'
import { useT } from '../i18n'
import { Icon } from './Icon'

/** The way back to Luyện TOEIC, from what it opens. */
export function ToeicBack() {
  const t = useT()
  return (
    <Link to="/toeic" className="link-button row gap-1" style={{ alignSelf: 'flex-start' }}>
      <Icon name="chevron-left" size={16} />
      {t('nav.toeic')}
    </Link>
  )
}

import { Link } from 'react-router-dom'
import { useT } from '../i18n'
import { Icon } from './Icon'

/** The way back to the mock tests. */
export function MocksBack() {
  const t = useT()
  return (
    <Link to="/mocks" className="link-button row gap-1" style={{ alignSelf: 'flex-start' }}>
      <Icon name="chevron-left" size={16} />
      {t('mock.back')}
    </Link>
  )
}

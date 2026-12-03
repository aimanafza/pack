import { Link } from 'react-router-dom'
import styles from './SiteNav.module.css'

// The top bar on every public page: the wordmark (back to the landing page) and Sign in.
// On the landing page it floats over the hero; elsewhere it sits above the page.
export default function SiteNav({ floating = false }) {
  return (
    <nav className={`${styles.nav} ${floating ? styles.floating : ''}`}>
      <Link to="/" className={styles.wordmark} aria-label="PACK home">pack</Link>
      <Link to="/auth" className={styles.signIn}>Sign in</Link>
    </nav>
  )
}

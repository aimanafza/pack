import { Link } from 'react-router-dom'
import { isNativeApp } from '../../utils/platform.js'
import styles from './SiteFooter.module.css'

// The footer on every web page. White like the page above it, with no rule, so each
// page ends without a seam. The App Store / Play Store app leaves it out.
export default function SiteFooter() {
  if (isNativeApp()) return null
  return (
    <footer className={styles.footer}>
      <Link to="/" className={styles.brand} aria-label="PACK home">
        <img src="/favicon.svg" alt="" className={styles.mark} />
        <span className={styles.wordmark}>pack</span>
      </Link>
      <p className={styles.tagline}>Fashion accessible. Shopping intentional.</p>
      <nav className={styles.links} aria-label="About PACK">
        <Link to="/how-pack-earns" className={styles.link}>How PACK earns</Link>
        <Link to="/terms" className={styles.link}>Terms</Link>
        <Link to="/privacy" className={styles.link}>Privacy</Link>
        <Link to="/contact" className={styles.link}>Contact</Link>
      </nav>
      <p className={styles.copyright}>© 2026 PACK</p>
    </footer>
  )
}

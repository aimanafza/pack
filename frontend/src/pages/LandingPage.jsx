import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import useStore from '../store/index.js'
import WaitlistForm from '../components/landing/WaitlistForm.jsx'
import WaitlistBar from '../components/landing/WaitlistBar.jsx'
import MonthInReview from '../components/landing/MonthInReview.jsx'
import HowItWorks from '../components/landing/HowItWorks.jsx'
import styles from './LandingPage.module.css'

export default function LandingPage() {
  const token = useStore((s) => s.token)
  const navigate = useNavigate()

  useEffect(() => {
    if (token) navigate('/dashboard', { replace: true })
  }, [token, navigate])

  return (
    <div className={styles.page}>
      <WaitlistBar />

      {/* The nav floats over the hero, so both sit in one box below the bar */}
      <div className={styles.top}>
        <nav className={styles.nav}>
          <span className={styles.wordmark}>pack</span>
          <Link to="/auth" className={styles.navSignIn}>Sign in</Link>
        </nav>

        {/* Section 1, Hero: the month in review sheet */}
        <section className={styles.hero}>
          <MonthInReview />
        </section>
      </div>

      {/* What PACK is: the extension first, every feature, and why */}
      <HowItWorks />

      {/* Section 4 — Bottom CTA */}
      <section id="waitlist" className={styles.bottomCta}>
        <h2 className={styles.bottomHeadline}>Every trip deserves the right wardrobe.</h2>
        <WaitlistForm />
      </section>

      <footer className={styles.footer}>
        <p className={styles.footerText}>
          © 2026 PACK · <Link to="/privacy" className={styles.footerLink}>Privacy</Link>
        </p>
      </footer>
    </div>
  )
}

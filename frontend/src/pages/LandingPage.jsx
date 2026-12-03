import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import useStore from '../store/index.js'
import WaitlistForm from '../components/landing/WaitlistForm.jsx'
import WaitlistBar from '../components/landing/WaitlistBar.jsx'
import MonthInReview from '../components/landing/MonthInReview.jsx'
import HowItWorks from '../components/landing/HowItWorks.jsx'
import WaitlistScene from '../components/landing/WaitlistScene.jsx'
import SiteNav from '../components/site/SiteNav.jsx'
import SiteFooter from '../components/site/SiteFooter.jsx'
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
        <SiteNav floating />

        {/* Section 1, Hero: the month in review sheet */}
        <section className={styles.hero}>
          <MonthInReview />
        </section>
      </div>

      {/* What PACK is: the extension first, every feature, and why */}
      <HowItWorks />

      {/* The waitlist, with people seen from above walking past around it */}
      <section id="waitlist" className={styles.bottomCta}>
        <WaitlistScene />
        <div className={styles.bottomCopy}>
          <h2 className={styles.bottomHeadline}>Every day deserves the right wardrobe.</h2>
          <WaitlistForm />
        </div>
      </section>

      <SiteFooter />
    </div>
  )
}

import { Link } from 'react-router-dom'
import BackLink from '../components/ui/BackLink.jsx'
import WaitlistBar from '../components/landing/WaitlistBar.jsx'
import SiteNav from '../components/site/SiteNav.jsx'
import SiteFooter from '../components/site/SiteFooter.jsx'
import styles from './InfoPage.module.css'

// One address for everything while PACK is small
const CONTACT = 'hey@textpack.co'

export default function ContactPage() {
  return (
    <div className={styles.page}>
      <WaitlistBar />
      <SiteNav />

      <main className={styles.main}>
        <article className={styles.article}>
          <BackLink to="/">Home</BackLink>
          <p className={styles.label}>Contact</p>
          <h1 className={styles.title}>Say hello.</h1>

          <p className={styles.lead}>
            PACK is small, and every email is read by a person. Write to{' '}
            <a href={`mailto:${CONTACT}`}>{CONTACT}</a> and we&apos;ll reply within a few days.
          </p>

          <section className={styles.section}>
            <h2 className={styles.heading}>What to write about</h2>
            <ul className={styles.list}>
              <li><strong>Help with your account.</strong> Send it from the address you signed up with, so we can find you.</li>
              <li><strong>Deleting your data.</strong> Ask from your sign-up address and we&apos;ll delete everything within 30 days. <Link to="/privacy">Privacy</Link> explains what that covers.</li>
              <li><strong>Something not working.</strong> Tell us what you were doing and what you expected, and add a screenshot if you can.</li>
              <li><strong>Press and partnerships.</strong> Tell us a little about you and what you have in mind.</li>
            </ul>
          </section>
        </article>
      </main>

      <SiteFooter />
    </div>
  )
}

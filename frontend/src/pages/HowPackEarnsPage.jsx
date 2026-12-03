import { Link } from 'react-router-dom'
import BackLink from '../components/ui/BackLink.jsx'
import WaitlistBar from '../components/landing/WaitlistBar.jsx'
import SiteNav from '../components/site/SiteNav.jsx'
import SiteFooter from '../components/site/SiteFooter.jsx'
import styles from './InfoPage.module.css'

// How PACK makes money, written for shoppers. It must match what the code does:
// affiliate links are made only by the /shop/go redirect after a tap on "View"
// (backend/app/services/catalog.py), and the extension never adds or swaps codes.
const CONTACT = 'hey@textpack.co'
const UPDATED = '3 December 2026'

export default function HowPackEarnsPage() {
  return (
    <div className={styles.page}>
      <WaitlistBar />
      <SiteNav />

      <main className={styles.main}>
        <article className={styles.article}>
          <BackLink to="/">Home</BackLink>
          <p className={styles.label}>How PACK earns</p>
          <h1 className={styles.title}>Buy less, and we&apos;re still fine with that.</h1>
          <p className={styles.updated}>Last updated {UPDATED}</p>

          <p className={styles.lead}>
            PACK exists to help you wear what you own and buy only what works. So you should know
            exactly how it makes money, and how that never pushes you to buy more.
          </p>

          <section className={styles.section}>
            <h2 className={styles.heading}>Affiliate links in Shop</h2>
            <p className={styles.text}>
              When Shop suggests a piece and you tap <em>View</em>, we may send you to the shop through
              an affiliate link. If you then buy it, that shop may pay PACK a small commission. You
              pay the same price either way.
            </p>
          </section>

          <section className={styles.section}>
            <h2 className={styles.heading}>The rules we hold ourselves to</h2>
            <ul className={styles.list}>
              <li><strong>Only when you tap.</strong> An affiliate link is made only at the moment you tap <em>View</em>. Nothing is added when a page loads, and nothing runs in the background.</li>
              <li><strong>Suggestions come first.</strong> What Shop suggests is chosen from the gaps in your wardrobe, never by which shop pays more.</li>
              <li><strong>The extension stays out of it.</strong> When you shop elsewhere, the PACK extension never adds codes, swaps anyone else&apos;s links, or slips in coupons. It only checks a piece when you ask it to.</li>
              <li><strong>Secondhand earns nothing.</strong> Secondhand shops near you are listed because they&apos;re near you, with no commission involved.</li>
              <li><strong>Your data isn&apos;t for sale.</strong> Searches sent to shops describe a piece, like &quot;camel wool trousers&quot;, never you or your wardrobe. <Link to="/privacy">Privacy</Link> has the details.</li>
            </ul>
          </section>

          <section className={styles.section}>
            <h2 className={styles.heading}>Questions</h2>
            <p className={styles.text}>
              If a link ever looks wrong, or you&apos;d like to know more, write to{' '}
              <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
            </p>
          </section>
        </article>
      </main>

      <SiteFooter />
    </div>
  )
}

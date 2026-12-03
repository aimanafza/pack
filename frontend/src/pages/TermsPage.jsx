import { Link } from 'react-router-dom'
import BackLink from '../components/ui/BackLink.jsx'
import WaitlistBar from '../components/landing/WaitlistBar.jsx'
import SiteNav from '../components/site/SiteNav.jsx'
import SiteFooter from '../components/site/SiteFooter.jsx'
import styles from './InfoPage.module.css'

// Plain-language terms of use for textpack.co and the PACK Chrome extension.
// Keep in step with the Privacy page and How PACK earns, which it links to.
const CONTACT = 'hey@textpack.co'
const UPDATED = '3 December 2026'

export default function TermsPage() {
  return (
    <div className={styles.page}>
      <WaitlistBar />
      <SiteNav />

      <main className={styles.main}>
        <article className={styles.article}>
          <BackLink to="/">Home</BackLink>
          <p className={styles.label}>Terms</p>
          <h1 className={styles.title}>The fine print, in plain words.</h1>
          <p className={styles.updated}>Last updated {UPDATED}</p>

          <p className={styles.lead}>
            These terms cover using PACK at textpack.co and as a Chrome extension. PACK is built and
            run by Aiman Afzal Arain. By making an account or using PACK, you agree to them. If
            anything here is unclear, write to <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
          </p>

          <section className={styles.section}>
            <h2 className={styles.heading}>Your account</h2>
            <ul className={styles.list}>
              <li>You need to be 16 or older to use PACK.</li>
              <li>One account per person. Keep your password to yourself, and tell us if you think someone else has used your account.</li>
              <li>PACK is in early access. Features will change as we build, and some may come and go.</li>
            </ul>
          </section>

          <section className={styles.section}>
            <h2 className={styles.heading}>Your photos and wardrobe</h2>
            <ul className={styles.list}>
              <li><strong>They stay yours.</strong> You own the photos you upload and the wardrobe you build.</li>
              <li><strong>You let PACK use them to work for you.</strong> That means storing them, removing backgrounds, reading details from them, and styling and picturing outfits with them. Nothing else. <Link to="/privacy">Privacy</Link> explains exactly what we keep.</li>
              <li><strong>Only upload what you have the right to.</strong> Photos of your own clothes, and photos of yourself for your avatar. Please don't upload photos of other people without their permission.</li>
            </ul>
          </section>

          <section className={styles.section}>
            <h2 className={styles.heading}>What PACK suggests</h2>
            <p className={styles.text}>
              Outfits, packing lists, bag weights, weather and purchase checks are suggestions to help
              you decide, not promises. Pictures of looks on your avatar are illustrations, so colour,
              fit and fabric can differ from the real thing. Check your airline&apos;s baggage rules and
              the forecast yourself before you travel.
            </p>
          </section>

          <section className={styles.section}>
            <h2 className={styles.heading}>Shopping</h2>
            <p className={styles.text}>
              PACK doesn&apos;t sell clothes. When you open a piece from Shop, you go to another
              shop&apos;s website, and anything you buy there is between you and that shop, under their
              terms. Some of those links can earn PACK a small commission.{' '}
              <Link to="/how-pack-earns">How PACK earns</Link> explains when and how.
            </p>
          </section>

          <section className={styles.section}>
            <h2 className={styles.heading}>Using PACK fairly</h2>
            <p className={styles.text}>
              Please don&apos;t try to break, overload or copy PACK, collect data from it with bots or
              scripts, get into other people&apos;s accounts, or upload anything unlawful or hurtful.
              We may pause or close accounts that do.
            </p>
          </section>

          <section className={styles.section}>
            <h2 className={styles.heading}>Leaving</h2>
            <p className={styles.text}>
              You can stop using PACK at any time. To delete your account and everything in it, email{' '}
              <a href={`mailto:${CONTACT}`}>{CONTACT}</a> from the address you signed up with. If PACK
              ever shuts down, we&apos;ll email you first and give you time to save your looks.
            </p>
          </section>

          <section className={styles.section}>
            <h2 className={styles.heading}>Everything else</h2>
            <p className={styles.text}>
              We work hard to keep PACK running well, but we provide it as it is, without guarantees,
              as far as the law allows. If these terms change, we&apos;ll update the date above, and
              email you about anything significant.
            </p>
          </section>
        </article>
      </main>

      <SiteFooter />
    </div>
  )
}

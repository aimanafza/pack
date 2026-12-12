import { useEffect, useRef, useState } from 'react'
import ForwardLink from '../ui/ForwardLink.jsx'
import ExtensionDemo from './ExtensionDemo.jsx'
import WardrobeDemo from './WardrobeDemo.jsx'
import CheckDemo from './CheckDemo.jsx'
import DailyDemo from './DailyDemo.jsx'
import TripDemo from './TripDemo.jsx'
import WhyPack from './WhyPack.jsx'
import useStore from '../../store/index.js'
import styles from './HowItWorks.module.css'

// Set once the extension is live on the Chrome Web Store (Vercel env var)
const CHROME_STORE_URL = import.meta.env.VITE_CHROME_STORE_URL


const FEATURES = [
  {
    key: 'wardrobe',
    tab: 'Know your wardrobe',
    label: 'Wardrobe',
    head: 'Your wardrobe, finally in one place.',
    body: 'Snap your pieces once. PACK learns your style, your colours and your gaps, so every suggestion starts from clothes you already love.',
  },
  {
    key: 'daily',
    tab: 'Style your day',
    label: 'Plan',
    head: 'Today’s outfit, decided before you wake up.',
    body: 'No more standing at the closet every morning. PACK has already picked your look from your own wardrobe, around what you have on today and the weather. Swap a piece or ask for another, and you’re dressed in minutes.',
  },
  {
    key: 'trips',
    tab: 'Pack a trip',
    label: 'Trips',
    head: 'Every trip, planned and packed from what you own.',
    body: 'Tell PACK where you are going and what you have planned. You already know what you are wearing each day, chosen for your itinerary and the weather, and PACK packs only those pieces, rolled and folded to fit. Never pay an overweight baggage fee at the airport again.',
  },
  {
    key: 'check',
    tab: 'Check a purchase',
    label: 'Shop',
    head: 'See it on you, with your closet.',
    body: 'Before you pay, PACK dresses you in the piece with clothes you already own, so you can see the outfits it would actually make. Then the decision is yours.',
  },
]


function ChromeLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <circle cx="9" cy="9" r="9" fill="#fff" fillOpacity="0.12" />
      <path d="M9 5.4a3.6 3.6 0 1 1 0 7.2A3.6 3.6 0 0 1 9 5.4Z" fill="#fff" />
      <path d="M9 5.4H15.54A8.1 8.1 0 0 0 1.8 7.2L5.07 12.96A3.6 3.6 0 0 1 9 5.4Z" fill="#EA4335" />
      <path d="M9 5.4H15.54A8.1 8.1 0 0 1 16.2 9a8.1 8.1 0 0 1-4.14 7.02L8.82 10.08A3.6 3.6 0 0 0 12.6 9a3.6 3.6 0 0 0-.06-.6H9Z" fill="#FBBC05" />
      <path d="M9 12.6a3.6 3.6 0 0 1-3.93-4.04L1.8 7.2A8.1 8.1 0 0 0 9 17.1a8.1 8.1 0 0 0 3.06-.6L8.82 10.08A3.59 3.59 0 0 1 9 12.6Z" fill="#34A853" />
      <path d="M9 5.4H15.54A8.1 8.1 0 0 0 1.8 7.2L5.07 12.96A3.6 3.6 0 0 1 5.4 9a3.6 3.6 0 0 1 3.6-3.6Z" fill="#4285F4" />
    </svg>
  )
}

// Small, quiet mockups of the real screens, one per feature
function Mock({ kind, active }) {
  if (kind === 'check') {
    // A purchase check on his Shop page: the result, the jacket on him, and a pass
    return <CheckDemo active={active} />
  }
  if (kind === 'daily') {
    // A morning notification opens onto the day's planned look
    return <DailyDemo active={active} />
  }
  if (kind === 'trips') {
    // A two-day trip planned from an itinerary, reviewed, restyled and packed
    return <TripDemo active={active} />
  }
  // The wardrobe filling itself in while PACK learns the style
  return <WardrobeDemo active={active} />
}

// One feature: its demo beside its copy
function FeaturePanel({ feature, active, panelRef }) {
  return (
    <div
      ref={panelRef}
      data-key={feature.key}
      className={`${styles.panel} ${styles.panelWide}`}
      role="tabpanel"
      id={`panel-${feature.key}`}
      aria-labelledby={`tab-${feature.key}`}
    >
      <div>
        <Mock kind={feature.key} active={active} />
      </div>
      <div className={styles.panelText}>
        <p className={styles.label}>{feature.label}</p>
        <h3 className={styles.panelHead}>{feature.head}</h3>
        <p className={styles.lead}>{feature.body}</p>
        <ForwardLink href="#waitlist">Join the waitlist</ForwardLink>
      </div>
    </div>
  )
}

// The middle of the landing page: what PACK is, the extension first, everything it
// does, and why. Shopping with intention is the thread through all of it.
export default function HowItWorks() {
  const extensionAccess = useStore((s) => s.user?.extension_access)
  const [active, setActive] = useState(FEATURES[0].key)
  const [progress, setProgress] = useState(0)
  const [pinned, setPinned] = useState(false)
  const scrollRef = useRef(null)
  const tabsRef = useRef(null)
  const panelRefs = useRef({})
  const feature = FEATURES.find((f) => f.key === active)

  // On wider screens the section pins in place and scrolling steps through the tabs
  // one at a time before the page moves on. Phones keep plain tabs: the mockup and
  // copy are taller than the screen, so pinning would hide part of them.
  useEffect(() => {
    const wide = window.matchMedia('(min-width: 768px)')
    const sync = () => setPinned(wide.matches)
    sync()
    wide.addEventListener('change', sync)
    return () => wide.removeEventListener('change', sync)
  }, [])

  useEffect(() => {
    if (!pinned) return
    function onScroll() {
      const box = scrollRef.current?.getBoundingClientRect()
      if (!box) return
      const travel = box.height - window.innerHeight
      const p = Math.min(Math.max(-box.top / travel, 0), 0.9999)
      setProgress(p)
      setActive(FEATURES[Math.floor(p * FEATURES.length)].key)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [pinned])

  // Phones: every feature is stacked, and the one crossing the middle of the screen
  // is the current one
  useEffect(() => {
    if (pinned) return undefined
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) setActive(e.target.dataset.key) })
    }, { rootMargin: '-45% 0px -50% 0px' })
    Object.values(panelRefs.current).forEach((el) => el && io.observe(el))
    return () => io.disconnect()
  }, [pinned])

  // Phones: keep the current tab centred in the sticky tab bar
  const centredOnce = useRef(false)
  useEffect(() => {
    if (pinned) return
    const bar = tabsRef.current
    const tab = bar?.querySelector(`#tab-${active}`)
    if (!bar || !tab) return
    bar.scrollTo({
      left: tab.offsetLeft - (bar.clientWidth - tab.offsetWidth) / 2,
      behavior: centredOnce.current ? 'smooth' : 'auto',
    })
    centredOnce.current = true
  }, [active, pinned])

  function pick(key) {
    if (!pinned) {
      // Scroll to that section, clear of the sticky tab bar
      const el = panelRefs.current[key]
      if (!el) return setActive(key)
      const barHeight = tabsRef.current?.offsetHeight || 0
      window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - barHeight - 12, behavior: 'smooth' })
      return undefined
    }
    // Scroll to the middle of that tab's stretch, so the page and the tab agree
    const box = scrollRef.current.getBoundingClientRect()
    const travel = box.height - window.innerHeight
    const i = FEATURES.findIndex((f) => f.key === key)
    window.scrollTo({ top: window.scrollY + box.top + travel * ((i + 0.5) / FEATURES.length), behavior: 'smooth' })
  }

  return (
    <>
      {/* The extension, the reason to join */}
      <section className={styles.extension} aria-labelledby="extension-title">
        <div className={styles.extensionText}>
          <p className={styles.label}>The PACK extension</p>
          <h2 id="extension-title" className={styles.display}>
            Ask PACK <em>before</em> you buy.
          </h2>
          <p className={styles.lead}>
            On any shop&apos;s product page, PACK checks the piece against the clothes you already own:
            how many outfits it makes, what it repeats, and whether it fills a real gap.
          </p>
          {/* In testing: the store link shows only to accounts given access */}
          {CHROME_STORE_URL && extensionAccess ? (
            <a href={CHROME_STORE_URL} className={styles.chromeBtn} target="_blank" rel="noreferrer">
              <ChromeLogo /> Add to Chrome · Free
            </a>
          ) : (
            <span className={`${styles.chromeBtn} ${styles.chromeSoon}`}><ChromeLogo /> Coming soon to Chrome</span>
          )}
          <div className={styles.flows}>
            <p><strong>New to PACK?</strong> Join the waitlist, build your wardrobe, then add the extension.</p>
            <p><strong>Already a member?</strong> Add it to Chrome, connect, and your wardrobe loads on its own.</p>
          </div>
        </div>

        {/* The extension itself, playing through a real check when it scrolls into view */}
        <ExtensionDemo />
      </section>

      {/* Everything PACK does, one feature at a time */}
      <section
        ref={scrollRef}
        className={pinned ? styles.featuresTrack : undefined}
        style={pinned ? { height: `calc(100vh + ${FEATURES.length - 1} * 75vh)` } : undefined}
        aria-labelledby="features-title"
      >
      <div className={`${styles.features} ${pinned ? styles.featuresPinned : ''}`}>
        <p className={`${styles.label} ${styles.labelLeft}`}>How PACK works</p>
        <h2 id="features-title" className={`${styles.display} ${styles.center}`}>
          Everything starts from <em>your</em> wardrobe.
        </h2>
        <div className={styles.tabBar}>
          <div className={styles.tabs} role="tablist" aria-label="What PACK does" ref={tabsRef}>
            {FEATURES.map((f) => (
              <button
                key={f.key}
                type="button"
                role="tab"
                id={`tab-${f.key}`}
                aria-selected={active === f.key}
                aria-controls={`panel-${f.key}`}
                className={active === f.key ? styles.tabOn : styles.tab}
                onClick={() => pick(f.key)}
              >
                {f.tab}
              </button>
            ))}
          </div>
        </div>
        {pinned && (
          <div className={styles.progress} aria-hidden="true">
            <span style={{ width: `${progress * 100}%` }} />
          </div>
        )}

        {pinned ? (
          <FeaturePanel key={feature.key} feature={feature} active />
        ) : (
          // Phones: one after another, read top to bottom
          <div className={styles.stack}>
            {FEATURES.map((f) => (
              <FeaturePanel
                key={f.key}
                feature={f}
                active={active === f.key}
                panelRef={(el) => { panelRefs.current[f.key] = el }}
              />
            ))}
          </div>
        )}
      </div>
      </section>

      {/* Why: the case for shopping with intention */}
      <WhyPack />
    </>
  )
}

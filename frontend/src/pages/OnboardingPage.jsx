import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import api from '../utils/api.js'
import useStore from '../store/index.js'
import useBulkUpload from '../store/bulkUpload.js'
import { useWardrobe } from '../hooks/useWardrobe.js'
import BackLink from '../components/ui/BackLink.jsx'
import SiteFooter from '../components/site/SiteFooter.jsx'
import styles from './OnboardingPage.module.css'
import PhotoGuide from '../components/wardrobe/PhotoGuide.jsx'
import TakePhotoButton from '../components/wardrobe/TakePhotoButton.jsx'

const ITEM = (name) => `/landing/items/${name}.webp`
const LOOK = (name) => `/landing/looks/${name}.webp`

// Four steps, one screen each. It's a real page, not a layer over the app, so it
// lays out the same way at every window size and on phones. Each screen fades in
// with CSS, so moving on never waits for an animation to finish.
const STEPS = [
  { key: 'welcome', label: 'Welcome' },
  { key: 'wardrobe', label: 'Your wardrobe' },
  { key: 'tour', label: 'A look around' },
  { key: 'avatar', label: 'Your avatar' },
]

// One slide per tab in the app's navigation, in the same order
const TOUR = [
  {
    tab: 'Home',
    head: 'Your day, at a glance.',
    body: "Today's look, the weather, and what's coming up next, every time you open PACK.",
    visual: { kind: 'look', src: LOOK('lisa_picnic'), caption: "Today's look" },
  },
  {
    tab: 'Wardrobe',
    head: 'Everything you own, in one place.',
    body: 'Every piece you add lives here. PACK learns your colours, shapes and gaps from it, so nothing gets bought twice.',
    visual: { kind: 'items', srcs: [ITEM('cream_knit'), ITEM('black_coat'), ITEM('dark_jeans'), ITEM('leather_boots')] },
  },
  {
    tab: 'Plan',
    head: 'Every day and every trip, planned.',
    body: 'Pick a day on the calendar for a look, or plan a whole trip packed to fit your bag.',
    visual: { kind: 'look', src: LOOK('nyc_day2'), caption: 'New York, day two' },
  },
  {
    tab: 'Shop',
    head: 'Check it before you buy it.',
    body: "See what your wardrobe is missing, and check any piece against what you own before you pay for it.",
    visual: { kind: 'check', src: ITEM('suede_chore_jacket'), verdict: 'Sleep on it.' },
  },
  {
    tab: 'Profile',
    head: 'Your style, learned.',
    body: 'Your style DNA, the looks you’ve saved, and your avatar all live here.',
    visual: { kind: 'look', src: LOOK('lisa_gallery'), caption: 'Saved look' },
  },
]

const SAVED_STEP = 'pack_onboarding_step'

function remember(key, value) {
  try {
    if (value == null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch { /* private mode: nothing to remember */ }
}

function savedStep() {
  try { return localStorage.getItem(SAVED_STEP) } catch { return null }
}

// Onboarding is done: saved on the account, so it never shows again on any device
async function markOnboarded(updateUser) {
  remember(SAVED_STEP, null)
  updateUser({ onboarded: true })
  try { await api.post('/api/v1/auth/me/onboarded') } catch { /* tried again next time they finish or skip */ }
}

function Progress({ index }) {
  return (
    <ol className={styles.progress} aria-label={`Step ${index + 1} of ${STEPS.length}`}>
      {STEPS.map((s, i) => (
        <li key={s.key} className={i <= index ? styles.progressOn : styles.progressStep}>
          <span className={styles.progressBar} aria-hidden="true" />
          <span className={styles.progressLabel}>{s.label}</span>
        </li>
      ))}
    </ol>
  )
}

function TourVisual({ visual }) {
  if (visual.kind === 'items') {
    return (
      <div className={styles.itemGrid}>
        {visual.srcs.map((src) => (
          <div key={src} className={styles.itemTile}><img src={src} alt="" /></div>
        ))}
      </div>
    )
  }
  if (visual.kind === 'check') {
    return (
      <figure className={styles.checkCard}>
        <div className={styles.itemTile}><img src={visual.src} alt="" /></div>
        <figcaption className={styles.verdict}>{visual.verdict}</figcaption>
      </figure>
    )
  }
  return (
    <figure className={styles.lookCard}>
      <img src={visual.src} alt="" className={styles.lookImg} />
      <figcaption className={styles.caption}>{visual.caption}</figcaption>
    </figure>
  )
}

export default function OnboardingPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const user = useStore((s) => s.user)
  const setUser = useStore((s) => s.setUser)
  const updateUser = useStore((s) => s.updateUser)
  const wardrobe = useStore((s) => s.wardrobe)
  const { fetchWardrobe } = useWardrobe()
  const startUploads = useBulkUpload((s) => s.startUploads)
  const fileInputRef = useRef(null)

  // ?step=tour brings people back after reviewing their uploads; otherwise pick up
  // wherever they stopped last time
  const resumeAt = STEPS.findIndex((s) => s.key === (searchParams.get('step') || user?.onboarding_step || savedStep()))
  const [index, setIndex] = useState(resumeAt > 0 ? resumeAt : 0)
  const [slide, setSlide] = useState(0)
  const step = STEPS[index].key

  useEffect(() => { fetchWardrobe() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // After a refresh the account isn't loaded yet: fetch it to know if onboarding is done
  useEffect(() => {
    if (user) return
    api.get('/api/v1/auth/me').then(({ data }) => setUser(data.data)).catch(() => {})
  }, [user, setUser])

  // Remembered on this device and on the account, so signing in on a phone halfway
  // through continues from the same step
  useEffect(() => {
    remember(SAVED_STEP, step)
    if (!user || user.onboarded || user.onboarding_step === step) return
    updateUser({ onboarding_step: step })
    api.patch('/api/v1/auth/me/onboarding-step', { step }).catch(() => {})
  }, [step]) // eslint-disable-line react-hooks/exhaustive-deps

  // Each step starts at the top, which matters on phones
  useEffect(() => { window.scrollTo(0, 0) }, [index, slide])

  const firstName = (user?.name || '').trim().split(/\s+/)[0]

  function go(next) {
    setIndex(next)
    setSlide(0)
  }

  // One step forward or back, shared by the buttons and the arrow keys. The last
  // step has no "next": building the avatar or leaving it for later is a real choice,
  // so it waits for a button.
  function next() {
    if (step === 'welcome') go(1)
    else if (step === 'wardrobe') go(2)
    else if (step === 'tour') {
      if (slide < TOUR.length - 1) setSlide(slide + 1)
      else go(3)
    }
  }

  function back() {
    if (step === 'wardrobe') go(0)
    else if (step === 'tour') {
      if (slide > 0) setSlide(slide - 1)
      else go(1)
    } else if (step === 'avatar') {
      setIndex(2)
      setSlide(TOUR.length - 1)
    }
  }

  // Right arrow or Enter moves on, left arrow goes back. Left alone while someone is
  // typing, and when a modifier is held, so browser shortcuts keep working. Enter on a
  // focused button or link presses that instead, as it always does.
  const keyHandler = useRef(null)
  keyHandler.current = (e) => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    const t = e.target
    if (t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return
    if (e.key === 'Enter' && t instanceof HTMLElement && t.closest('button, a')) return
    if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); next() }
    if (e.key === 'ArrowLeft') { e.preventDefault(); back() }
  }
  useEffect(() => {
    const onKey = (e) => keyHandler.current(e)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function skip() {
    markOnboarded(updateUser)
    navigate('/dashboard', { replace: true })
  }

  // Onboarding finishes once the avatar is saved (the builder marks it), so Back from
  // the builder still lands here
  function buildAvatar() {
    navigate('/profile/build-avatar?from=onboarding')
  }

  function choosePhotos(fileList) {
    const files = [...(fileList || [])].filter((f) => f.type.startsWith('image/'))
    if (files.length === 0) return
    startUploads(files)
    navigate('/wardrobe/review?from=onboarding')
  }

  const tour = TOUR[slide]

  // Done already: there's nothing to redo here
  if (user?.onboarded) return <Navigate to="/dashboard" replace />
  // Wait for the account before showing anything, so finished members never see a flash of it
  if (!user) return null

  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Link to="/dashboard" className={styles.wordmark} aria-label="PACK home">pack</Link>
        <Progress index={index} />
        <button type="button" className={styles.skip} onClick={skip}>Skip for now</button>
      </header>

      <p className={styles.keyHint} aria-hidden="true">Use the left and right arrow keys to move between steps</p>

      <main className={styles.main}>
        {step === 'welcome' && (
          <section key="welcome" className={styles.step}>
            <div className={styles.copy}>
              <p className={styles.label}>Welcome</p>
              <h1 className={styles.headline}>
                {firstName ? <>Hello, {firstName}.<br /></> : null}
                <em>Let&apos;s get you dressed.</em>
              </h1>
              <p className={styles.body}>
                Three things and you&apos;re set: add a few pieces you own, take a quick look
                around, then build your avatar so every look is shown on you.
              </p>
              <div className={styles.actions}>
                <button type="button" className={styles.primary} onClick={next}>Let&apos;s start</button>
              </div>
            </div>
            <div className={styles.visual} aria-hidden="true">
              <div className={styles.welcomeStack}>
                <img src={LOOK('lisa_picnic')} alt="" />
                <img src={LOOK('omar_lunch')} alt="" />
                <img src={LOOK('gala_night')} alt="" />
              </div>
            </div>
          </section>
        )}

        {step === 'wardrobe' && (
          <section key="wardrobe" className={styles.step}>
            <div className={styles.copy}>
              <p className={styles.label}>Step 1 of 3</p>
              <h1 className={styles.headline}>Start with <em>what you own.</em></h1>
              <p className={styles.body}>
                Photograph a few pieces you wear often, one piece per photo, laid flat or on a
                hanger. Choose as many as you like at once. PACK reads the details for you.
              </p>
              <div className={styles.photoGuide}>
                <PhotoGuide />
              </div>
              {wardrobe.length > 0 && (
                <p className={styles.status} role="status">
                  {wardrobe.length === 1 ? '1 piece' : `${wardrobe.length} pieces`} in your wardrobe so far.
                </p>
              )}
              <div className={styles.actions}>
                <button type="button" className={styles.primary} onClick={() => fileInputRef.current?.click()}>
                  {wardrobe.length > 0 ? 'Add more photos' : 'Add photos'}
                </button>
                <TakePhotoButton className={styles.secondary} onFiles={choosePhotos} />
                {wardrobe.length > 0 ? (
                  <button type="button" className={styles.secondary} onClick={next}>Continue</button>
                ) : (
                  <button type="button" className={styles.textBtn} onClick={next}>Do this later</button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className={styles.fileInput}
                onChange={(e) => { choosePhotos(e.target.files); e.target.value = '' }}
              />
            </div>
            <div className={styles.visual} aria-hidden="true">
              <div className={styles.itemGrid}>
                {['white_tee', 'olive_overshirt', 'red_cami', 'charcoal_trousers', 'brown_skirt', 'loafers'].map((n) => (
                  <div key={n} className={styles.itemTile}><img src={ITEM(n)} alt="" /></div>
                ))}
              </div>
            </div>
          </section>
        )}

        {step === 'tour' && (
          <section key={`tour-${slide}`} className={styles.step}>
            <div className={styles.copy}>
              <p className={styles.label}>Step 2 of 3 · {tour.tab}</p>
              <h1 className={styles.headline}>{tour.head}</h1>
              <p className={styles.body}>{tour.body}</p>
              <div className={styles.slideDots} aria-label={`${slide + 1} of ${TOUR.length}`}>
                {TOUR.map((t, i) => (
                  <span key={t.tab} className={i === slide ? styles.slideDotOn : styles.slideDot} />
                ))}
              </div>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={styles.primary}
                  onClick={next}
                >
                  {slide < TOUR.length - 1 ? `Next: ${TOUR[slide + 1].tab}` : 'Continue'}
                </button>
                <BackLink onClick={back}>Back</BackLink>
              </div>
            </div>
            <div className={styles.visual} aria-hidden="true">
              <TourVisual visual={tour.visual} />
            </div>
          </section>
        )}

        {step === 'avatar' && (
          <section key="avatar" className={styles.step}>
            <div className={styles.copy}>
              <p className={styles.label}>Step 3 of 3</p>
              <h1 className={styles.headline}>Now, <em>meet yourself.</em></h1>
              <p className={styles.body}>
                Upload a few photos of yourself and PACK builds an avatar that looks like you.
                From then on, every outfit and every purchase check is shown on you, not on a
                model. It takes about two minutes.
              </p>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={styles.primary}
                  onClick={buildAvatar}
                >
                  Build my avatar
                </button>
                <button type="button" className={styles.secondary} onClick={skip}>I&apos;ll do it later</button>
              </div>
              <BackLink onClick={back} className={styles.stepBack}>Back</BackLink>
            </div>
            <div className={styles.visual} aria-hidden="true">
              <div className={styles.welcomeStack}>
                <img src={LOOK('rewear_saturday')} alt="" />
                <img src={LOOK('lisa_gallery')} alt="" />
                <img src={LOOK('omar_weekend')} alt="" />
              </div>
            </div>
          </section>
        )}
      </main>

      <SiteFooter />
    </div>
  )
}

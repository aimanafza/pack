import { useEffect, useRef, useState } from 'react'
import CalendarConnect from '../components/settings/CalendarConnect.jsx'
import { shareLocationNow } from '../utils/location.js'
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
import PreferencesFields, { hasPreferences, preferencesFrom } from '../components/profile/PreferencesFields.jsx'
import UnitsFields from '../components/settings/UnitsFields.jsx'
import prefStyles from '../components/profile/PreferencesModal.module.css'
import { STYLING_MINIMUM } from '../utils/wardrobeReady.js'
import { IMAGE_ACCEPT, isImageFile } from '../utils/images.js'
import { forgetProfileTab } from '../utils/tabMemory.js'

const ITEM = (name) => `/landing/items/${name}.webp`
const LOOK = (name) => `/landing/looks/${name}.webp`

// Six steps, one screen each. It's a real page, not a layer over the app, so it
// lays out the same way at every window size and on phones. Each screen fades in
// with CSS, so moving on never waits for an animation to finish.
const STEPS = [
  { key: 'welcome', label: 'Welcome' },
  { key: 'wardrobe', label: 'Your wardrobe' },
  { key: 'style', label: 'Your style' },
  { key: 'days', label: 'Your days' },
  { key: 'tour', label: 'How it works' },
  { key: 'avatar', label: 'Your avatar' },
]

// One person's month with PACK, told in five slides. Each slide is one tab of the
// app, so by the end they've seen what every tab does and why.
const TOUR = [
  {
    tab: 'Wardrobe',
    head: 'Meet Lisa. She starts with what she owns.',
    body: 'One evening she photographs twelve pieces on her bed. PACK reads each one: the red cami is silk, the white dress is cotton, the spotted heels go with almost everything.',
    visual: { kind: 'items', srcs: [ITEM('red_cami'), ITEM('cotton_dress'), ITEM('brown_skirt'), ITEM('dalmatian_heels')] },
  },
  {
    tab: 'Home',
    head: 'Tuesday, a gallery afternoon.',
    body: "Over breakfast she opens PACK. It's 18 degrees and dry, so PACK pairs the red cami with the suede skirt and her spotted heels, shown on her.",
    visual: { kind: 'look', src: LOOK('lisa_gallery'), caption: 'Tuesday, gallery afternoon' },
  },
  {
    tab: 'Plan',
    head: 'Four days in Paris, one carry-on.',
    body: "She tells PACK her dates and that she's only taking a carry-on. PACK checks the weather for each day, dresses every one, and keeps it all under the weight limit.",
    visual: { kind: 'look', src: LOOK('lisa_paris'), caption: 'Paris, day one' },
  },
  {
    tab: 'Shop',
    head: 'Before she buys, she checks.',
    body: 'Lisa finds a lace corset online. PACK sees it works with only two of her pieces and tells her to sleep on it. She keeps the money for something that fits her wardrobe.',
    visual: { kind: 'check', src: ITEM('lace_corset'), verdict: 'Sleep on it.' },
  },
  {
    tab: 'Profile',
    head: 'A month later, PACK knows her style.',
    body: 'Her profile shows what she reaches for most, the looks she saved, and the gaps worth filling. The more she wears, the better PACK gets.',
    visual: { kind: 'pair', srcs: [LOOK('lisa_gallery'), LOOK('lisa_picnic')], caption: 'Her saved looks' },
  },
]

// What onboarding asks for before moving on: enough for one outfit. A dress counts as
// a top and a bottom, as it does everywhere else in PACK.
const STARTER = [
  { key: 'top', one: 'A top', label: 'tops' },
  { key: 'bottom', one: 'A bottom', label: 'bottoms' },
  { key: 'shoes', one: 'A pair of shoes', label: 'shoes' },
]

function starterCounts(wardrobe) {
  const counts = { top: 0, bottom: 0, shoes: 0 }
  for (const item of wardrobe || []) {
    const category = String(item.category || '').toLowerCase()
    if (category === 'dress') { counts.top += 1; counts.bottom += 1 } else if (category in counts) counts[category] += 1
  }
  return counts
}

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
  if (visual.kind === 'pair') {
    return (
      <figure className={styles.lookPair}>
        <div className={styles.lookPairRow}>
          {visual.srcs.map((src) => <img key={src} src={src} alt="" className={styles.lookImg} />)}
        </div>
        <figcaption className={styles.caption}>{visual.caption}</figcaption>
      </figure>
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

  // ?step=wardrobe brings people back after reviewing their uploads; otherwise pick up
  // wherever they stopped last time
  const resumeAt = STEPS.findIndex((s) => s.key === (searchParams.get('step') || user?.onboarding_step || savedStep()))
  const [index, setIndex] = useState(resumeAt > 0 ? resumeAt : 0)
  const [slide, setSlide] = useState(0)
  const step = STEPS[index].key
  const updatePreferences = useStore((s) => s.updatePreferences)
  const [prefs, setPrefs] = useState(() => preferencesFrom(user?.preferences))
  const [savingPrefs, setSavingPrefs] = useState(false)
  const [prefsError, setPrefsError] = useState('')
  const [locationShared, setLocationShared] = useState('')
  // Back from Google or Microsoft: say how connecting went
  const calendarNote = {
    connected: 'Calendar connected. PACK will dress you for what is on.',
    cancelled: 'Calendar not connected. You can connect it any time in Settings.',
    error: "That calendar didn't connect. Try again, or use a calendar link.",
  }[searchParams.get('calendar')] || ''

  async function shareLocation() {
    setLocationShared('asking')
    // Sharing here turns location back on if it was switched off in Settings
    if (useStore.getState().user?.location_on === false) {
      await api.patch('/api/v1/auth/me/location', { on: true }).catch(() => {})
      useStore.getState().updateUser({ location_on: true })
    }
    const loc = await shareLocationNow()
    setLocationShared(loc ? 'yes' : 'no')
  }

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

  // The account can arrive after the first render; show what they told PACK before
  useEffect(() => {
    if (user?.preferences && !hasPreferences(prefs)) setPrefs(preferencesFrom(user.preferences))
  }, [user?.preferences]) // eslint-disable-line react-hooks/exhaustive-deps

  // Each step starts at the top, which matters on phones
  useEffect(() => { window.scrollTo(0, 0) }, [index, slide])

  const firstName = (user?.name || '').trim().split(/\s+/)[0]
  const counts = starterCounts(wardrobe)
  const hasStarter = STARTER.every(({ key }) => counts[key] > 0)

  function go(next) {
    setIndex(next)
    setSlide(0)
  }

  // One step forward or back, shared by the buttons and the arrow keys. The last
  // step has no "next": building the avatar or leaving it for later is a real choice,
  // so it waits for a button.
  const at = (key) => STEPS.findIndex((s) => s.key === key)

  function next() {
    if (step === 'welcome') go(at('wardrobe'))
    else if (step === 'wardrobe') { if (hasStarter) go(at('style')) }
    else if (step === 'style') go(at('days'))
    else if (step === 'days') go(at('tour'))
    else if (step === 'tour') {
      if (slide < TOUR.length - 1) setSlide(slide + 1)
      else go(at('avatar'))
    }
  }

  function back() {
    if (step === 'wardrobe') go(at('welcome'))
    else if (step === 'style') go(at('wardrobe'))
    else if (step === 'days') go(at('style'))
    else if (step === 'tour') {
      if (slide > 0) setSlide(slide - 1)
      else go(at('days'))
    } else if (step === 'avatar') {
      setIndex(at('tour'))
      setSlide(TOUR.length - 1)
    }
  }

  // Saved only when they choose to; skipping leaves their preferences as they were
  async function savePreferences() {
    setSavingPrefs(true)
    setPrefsError('')
    try {
      const { data } = await api.patch('/api/v1/auth/me/preferences', prefs)
      updatePreferences(data.data.preferences)
      next()
    } catch {
      setPrefsError("Your style didn't save. Check your connection and try again, or skip for now.")
    } finally {
      setSavingPrefs(false)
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
    if (e.key === 'ArrowRight' || e.key === 'Enter') {
      e.preventDefault()
      // Moving on from the style step keeps what they picked
      if (step === 'style' && hasPreferences(prefs)) savePreferences()
      else next()
    }
    if (e.key === 'ArrowLeft') { e.preventDefault(); back() }
  }
  useEffect(() => {
    const onKey = (e) => keyHandler.current(e)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function skip() {
    markOnboarded(updateUser)
    forgetProfileTab()
    navigate('/dashboard', { replace: true })
  }

  // Onboarding finishes once the avatar is saved (the builder marks it), so Back from
  // the builder still lands here
  function buildAvatar() {
    navigate('/profile/build-avatar?from=onboarding')
  }

  function choosePhotos(fileList) {
    const files = [...(fileList || [])].filter(isImageFile)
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
                A few things and you&apos;re set: add some pieces you own, tell PACK your style,
                see how PACK works for one person, then build your avatar so every look is shown on you.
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
              <p className={styles.label}>Step 1 of 5</p>
              <h1 className={styles.headline}>Start with <em>what you own.</em></h1>
              <p className={styles.body}>
                Photograph a few pieces you wear often, one piece per photo, laid flat or on a
                hanger. To start, add at least one top, one bottom and a pair of shoes, so PACK
                can put an outfit together. Choose as many photos as you like at once.
              </p>
              <ul className={styles.starter} aria-label="What to add first">
                {STARTER.map(({ key, one }) => (
                  <li key={key} className={counts[key] > 0 ? styles.starterDone : styles.starterItem}>
                    <span className={styles.starterMark} aria-hidden="true">{counts[key] > 0 ? '✓' : ''}</span>
                    <span>{one}</span>
                    <span className={styles.starterCount}>
                      {counts[key] > 0 ? `${counts[key]} added` : 'Not yet'}
                    </span>
                  </li>
                ))}
              </ul>
              <p className={styles.starterNote}>
                Daily looks start once you have {STYLING_MINIMUM.top} tops, {STYLING_MINIMUM.bottom} bottoms
                and {STYLING_MINIMUM.shoes === 1 ? 'a pair' : `${STYLING_MINIMUM.shoes} pairs`} of shoes.
                Trip planning starts with a top, a bottom and shoes, plus your avatar. A dress counts
                as a top and a bottom.
              </p>
              <div className={styles.photoGuide}>
                <PhotoGuide />
              </div>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={hasStarter ? styles.secondary : styles.primary}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {wardrobe.length > 0 ? 'Add more photos' : 'Add photos'}
                </button>
                <TakePhotoButton className={styles.secondary} onFiles={choosePhotos} />
                {hasStarter ? (
                  <button type="button" className={styles.primary} onClick={next}>Continue</button>
                ) : (
                  // Pieces can be added later from the wardrobe; only this step is skipped
                  <button type="button" className={styles.textBtn} onClick={() => go(at('style'))}>Skip this step</button>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept={IMAGE_ACCEPT}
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

        {step === 'style' && (
          <section key="style" className={styles.step}>
            <div className={styles.copy}>
              <p className={styles.label}>Step 2 of 5</p>
              <h1 className={styles.headline}>Tell PACK <em>your style.</em></h1>
              <p className={styles.body}>
                PACK draws your avatar, dresses you and checks what you shop by these. Answer what
                you like and skip the rest. You can change them any time in Settings and your profile.
              </p>
              <div className={styles.prefsForm}>
                <PreferencesFields
                  value={prefs}
                  onChange={setPrefs}
                  afterGender={(
                    <section className={prefStyles.section}>
                      <p className={prefStyles.sectionLabel}>Units</p>
                      <p className={prefStyles.sectionHint}>How weights and heights show across PACK.</p>
                      <UnitsFields />
                    </section>
                  )}
                />
              </div>
              {prefsError && <p className={styles.prefsError} role="alert">{prefsError}</p>}
              <div className={styles.actions}>
                <button type="button" className={styles.primary} onClick={savePreferences} disabled={savingPrefs || !hasPreferences(prefs)}>
                  {savingPrefs ? 'Saving...' : 'Save and continue'}
                </button>
                <button type="button" className={styles.textBtn} onClick={next} disabled={savingPrefs}>Skip this step</button>
              </div>
              <BackLink onClick={back} className={styles.stepBack}>Back</BackLink>
            </div>
            <div className={styles.visual} aria-hidden="true">
              <div className={styles.welcomeStack}>
                <img src={LOOK('omar_lunch')} alt="" />
                <img src={LOOK('lisa_gallery')} alt="" />
                <img src={LOOK('nyc_day2')} alt="" />
              </div>
            </div>
          </section>
        )}

        {step === 'days' && (
          <section key="days" className={styles.step}>
            <div className={styles.copy}>
              <p className={styles.label}>Step 3 of 5</p>
              <h1 className={styles.headline}>Dressed for <em>your day.</em></h1>
              <p className={styles.body}>
                PACK styles each day by its weather. Connect your calendar too and it dresses you
                for what&apos;s on: the board meeting at nine, the dinner after.
              </p>

              <div className={styles.daysBlock}>
                <p className={styles.daysLabel}>Weather</p>
                <p className={styles.daysHint}>
                  PACK uses your location only to check the weather where you are, so each look suits
                  the day. It isn&apos;t shared with anyone.
                </p>
                {locationShared === 'yes' ? (
                  <p className={styles.daysDone}>Location shared. PACK will check your weather.</p>
                ) : (
                  <button type="button" className={styles.daysBtn} onClick={shareLocation} disabled={locationShared === 'asking'}>
                    {locationShared === 'asking' ? 'Waiting for your browser...' : 'Share my location'}
                  </button>
                )}
                {locationShared === 'no' && (
                  <p className={styles.daysHint}>
                    Your browser didn&apos;t share it. PACK styles you for a typical day this time of
                    year until you allow location in your browser settings.
                  </p>
                )}
              </div>

              <div className={styles.daysBlock}>
                <p className={styles.daysLabel}>Calendar <span className={styles.daysOptional}>optional</span></p>
                {calendarNote && <p className={styles.daysDone}>{calendarNote}</p>}
                <CalendarConnect back="/onboarding?step=days" />
              </div>

              <p className={styles.daysHint}>
                You can always turn your location on or off, and connect or disconnect your calendar,
                in Settings.
              </p>

              <div className={styles.actions}>
                <button type="button" className={styles.primary} onClick={next}>Continue</button>
                <BackLink onClick={back}>Back</BackLink>
              </div>
            </div>
            <div className={styles.visual} aria-hidden="true">
              <div className={styles.welcomeStack}>
                <img src={LOOK('rewear_thursday')} alt="" />
                <img src={LOOK('gala_night')} alt="" />
                <img src={LOOK('lisa_picnic')} alt="" />
              </div>
            </div>
          </section>
        )}

        {step === 'tour' && (
          <section key={`tour-${slide}`} className={styles.step}>
            <div className={styles.copy}>
              <p className={styles.label}>Step 4 of 5 · Lisa&apos;s month · {tour.tab}</p>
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
              <p className={styles.label}>Step 5 of 5</p>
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

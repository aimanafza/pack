import { useState, useRef, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import useStore from '../store/index.js'
import api from '../utils/api.js'
import styles from './AvatarBuilder.module.css'
import BackLink from '../components/ui/BackLink.jsx'
import SiteFooter from '../components/site/SiteFooter.jsx'
import BottomNav from '../components/layout/BottomNav.jsx'
import PageWrapper from '../components/layout/PageWrapper.jsx'
import { clearAvatarDraft, readAvatarDraft, writeAvatarDraft } from '../utils/avatarDraft.js'
import ChoicePills from '../components/wardrobe/ChoicePills.jsx'
import { GENDERS, preferencesFrom } from '../components/profile/PreferencesFields.jsx'
import { heightLabel, useHeightUnit } from '../utils/height.js'
import { IMAGE_ACCEPT, normalizeImage } from '../utils/images.js'
import { forgetProfileTab } from '../utils/tabMemory.js'

// The new-avatar flow, one screen each, shown in the step bar at the top
const BUILD_STEPS = ['Photos', 'Details', 'Fit', 'Base outfit', 'Style', 'Choose']

export default function AvatarBuilder() {
  const user = useStore((s) => s.user)
  const setUser = useStore((s) => s.setUser)

  // After a refresh the account isn't loaded yet; the saved draft and any existing
  // avatar both belong to it, so wait for it before showing anything
  useEffect(() => {
    if (user) return
    api.get('/api/v1/auth/me').then(({ data }) => setUser(data.data)).catch(() => {})
  }, [user, setUser])

  if (!user) return <div className={styles.frame} aria-busy="true" />
  return <AvatarBuilderFor user={user} />
}

function AvatarBuilderFor({ user }) {
  const [searchParams] = useSearchParams()
  const existingAvatar = user?.avatar
  const [showHub, setShowHub] = useState(() => !readAvatarDraft(user?.id))

  // If avatar exists and hub is shown, show update hub; otherwise build flow.
  // Without a gender on file, ask that first: the avatar is drawn to match it.
  let screen
  if (!user?.preferences?.gender) {
    screen = <StepGender />
  } else if (existingAvatar?.base_url && showHub) {
    screen = <UpdateAvatar avatar={existingAvatar} onStartBuild={() => setShowHub(false)} />
  } else if (existingAvatar?.base_url && !showHub) {
    screen = (
      <BuildAvatar
        defaultAppearance={existingAvatar.appearance}
        defaultFitProfile={existingAvatar.fit_profile}
        defaultPreferences={existingAvatar.preferences}
        onBackToHub={() => { setShowHub(true); window.scrollTo(0, 0) }}
      />
    )
  } else {
    screen = <BuildAvatar />
  }

  // Once onboarding is done this is an ordinary app page: the sidebar on laptops and
  // the five-tab bar on phones, like Wardrobe or Plan.
  const inOnboarding = user?.onboarded === false || searchParams.get('from') === 'onboarding'
  if (!inOnboarding) {
    return (
      <PageWrapper>
        <div className={styles.inApp}>{screen}</div>
      </PageWrapper>
    )
  }

  // During onboarding the sidebar would only lead back here, so laptops get the site
  // header and footer, and phones the five-tab bar.
  return (
    <div className={styles.frame}>
      <header className={styles.siteHeader}>
        <Link to="/dashboard" className={styles.wordmark} aria-label="PACK home">pack</Link>
      </header>
      {screen}
      <div className={styles.webFooter}><SiteFooter /></div>
      <BottomNav />
    </div>
  )
}

// The step bar for the new-avatar flow: one segment per step, labelled on laptops
function BuildProgress({ current }) {
  return (
    <ol className={styles.progress} aria-label={`Step ${current} of ${BUILD_STEPS.length}`}>
      {BUILD_STEPS.map((label, i) => (
        <li key={label} className={i < current ? styles.progressOn : styles.progressStep}>
          <span className={styles.progressBar} aria-hidden="true" />
          <span className={styles.progressLabel}>{label}</span>
        </li>
      ))}
    </ol>
  )
}

// The words on the left, the choices on the right (stacked on phones)
function StepLayout({ step, title, body, wide = false, children }) {
  return (
    <section className={`${styles.stepLayout} ${wide ? styles.stepLayoutWide : ''}`}>
      <div className={styles.stepCopy}>
        {step && <p className={styles.stepLabel}>Step {step} of {BUILD_STEPS.length}</p>}
        <h1 className={styles.heading}>{title}</h1>
        {body && <div className={styles.subheading}>{body}</div>}
      </div>
      <div className={styles.stepBody}>{children}</div>
    </section>
  )
}

// ─── Gender, asked once before any avatar is made ───────────────────────────
function StepGender() {
  const user = useStore((s) => s.user)
  const updatePreferences = useStore((s) => s.updatePreferences)
  const [gender, setGender] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function save() {
    setSaving(true)
    setError('')
    try {
      const { data } = await api.patch('/api/v1/auth/me/preferences', { ...preferencesFrom(user?.preferences), gender })
      updatePreferences(data.data.preferences)
    } catch {
      setError("That didn't save. Check your connection and try again.")
      setSaving(false)
    }
  }

  return (
    <StepLayout
      title="First, how do you identify?"
      body={<p>PACK draws your avatar and every look to match, alongside your photos.</p>}
    >
      <p className={styles.prefSectionLabel} id="avatar-gender">Gender</p>
      <ChoicePills
        options={GENDERS}
        value={gender}
        onChange={setGender}
        labelledBy="avatar-gender"
        customPlaceholder="Or describe it in your own words"
        customLabel="Describe your gender in your own words"
      />
      {error && <p className={styles.errorMsg} role="alert">{error}</p>}
      <button type="button" className={styles.btnPrimary} onClick={save} disabled={!gender || saving}>
        {saving ? 'Saving...' : 'Continue'}
      </button>
    </StepLayout>
  )
}

// ─── Build flow (new avatar, 6 steps) ────────────────────────────────────────

// Opened from onboarding's last step: Back returns there, and saving the avatar
// finishes onboarding
function useFromOnboarding() {
  const [searchParams] = useSearchParams()
  return searchParams.get('from') === 'onboarding'
}

function BuildAvatar({ defaultAppearance, defaultFitProfile, defaultPreferences, startAtStep = 1, onBackToHub }) {
  const navigate = useNavigate()
  const fromOnboarding = useFromOnboarding()
  const userId = useStore((s) => s.user?.id)

  // Pick up where this person left off: the step, everything answered so far, any
  // half-finished answers on the current step, and avatars already generated
  const [saved] = useState(() => readAvatarDraft(userId))
  const [currentStep, setCurrentStep] = useState(saved?.step || startAtStep)
  const [photoUrls, setPhotoUrls] = useState(saved?.photoUrls || [])
  const [analysis, setAnalysis] = useState(saved?.analysis || null)
  const [confirmedAppearance, setConfirmedAppearance] = useState(saved?.appearance || defaultAppearance || null)
  const [fitProfile, setFitProfile] = useState(saved?.fit || defaultFitProfile || null)
  const [avatarPreferences, setAvatarPreferences] = useState(saved?.prefs || defaultPreferences || null)
  const [baseOutfit, setBaseOutfit] = useState(saved?.baseOutfit || defaultPreferences?.base_outfit || DEFAULT_OUTFIT)
  const [partial, setPartial] = useState(saved?.partial || {})
  const [generated, setGenerated] = useState(saved?.generated || null)

  // Saved after every change. Nothing is worth saving until the photos have been read,
  // since the chosen files themselves can't be kept.
  useEffect(() => {
    if (photoUrls.length === 0) return
    writeAvatarDraft(userId, {
      step: currentStep, photoUrls, analysis, appearance: confirmedAppearance, fit: fitProfile,
      prefs: avatarPreferences, baseOutfit, partial, generated,
    })
  }, [userId, currentStep, photoUrls, analysis, confirmedAppearance, fitProfile, avatarPreferences, baseOutfit, partial, generated])

  // Steps report their unfinished answers here as people type and tap
  const keep = (key) => (value) => setPartial((p) => ({ ...p, [key]: value }))

  function goToStep(step) {
    setCurrentStep(step)
    window.scrollTo(0, 0)
  }

  function goBack() {
    if (currentStep > 1) goToStep(currentStep - 1)
    else if (onBackToHub) onBackToHub()
    else if (fromOnboarding) navigate('/onboarding?step=avatar')
    else navigate('/profile')
  }

  function handleStep1Complete({ photo_urls, analysis: a }) {
    setPhotoUrls(photo_urls)
    setAnalysis(a)
    // New photos: anything answered about the old ones no longer applies
    setPartial({})
    setGenerated(null)
    goToStep(2)
  }

  function handleStep2Complete(appearance) {
    setConfirmedAppearance(appearance)
    goToStep(3)
  }

  function handleStep3Complete(fit) {
    setFitProfile(fit)
    goToStep(4)
  }

  function handleStep4Complete(outfit) {
    setBaseOutfit(outfit)
    goToStep(5)
  }

  function handleStep5Complete(prefs) {
    setAvatarPreferences(prefs)
    // Settings changed, so earlier avatars no longer match them
    setGenerated(null)
    goToStep(6)
  }

  return (
    <div className={styles.page}>
      <div className={styles.topBar}>
        <BackLink onClick={goBack} className={styles.backBtn}>Back</BackLink>
        <BuildProgress current={currentStep} />
        <div className={styles.topBarSpacer} />
      </div>
      <div className={styles.content}>
        {currentStep === 1 && <StepUpload onNext={handleStep1Complete} />}
        {currentStep === 2 && <StepConfirm analysis={analysis} saved={partial.confirm} onDraft={keep('confirm')} onNext={handleStep2Complete} />}
        {currentStep === 3 && <StepFitProfile saved={partial.fit || fitProfile} onDraft={keep('fit')} onNext={handleStep3Complete} />}
        {currentStep === 4 && <StepBaseOutfit value={partial.outfit || baseOutfit} onDraft={keep('outfit')} onNext={handleStep4Complete} />}
        {currentStep === 5 && <StepPreferences appearance={confirmedAppearance} saved={partial.prefs} onDraft={keep('prefs')} onNext={handleStep5Complete} />}
        {currentStep === 6 && (
          <StepGenerate
            photoUrls={photoUrls}
            appearance={confirmedAppearance}
            fitProfile={fitProfile}
            preferences={{ ...(avatarPreferences || {}), base_outfit: baseOutfit }}
            saved={generated}
            onGenerated={setGenerated}
            onSaved={() => clearAvatarDraft(userId)}
          />
        )}
      </div>
    </div>
  )
}

// ─── Update hub (existing avatar) ────────────────────────────────────────────

function UpdateAvatar({ avatar, onStartBuild }) {
  const navigate = useNavigate()
  const updateUser = useStore((s) => s.updateUser)
  // mode: null | 'quick' | 'edit'
  const [mode, setMode] = useState(null)

  function switchMode(m) {
    setMode(m)
    window.scrollTo(0, 0)
  }
  const [selectedUrl, setSelectedUrl] = useState(avatar.base_url)

  // All variants: base + any extras from variation_urls that aren't the base
  const allVariants = [
    avatar.base_url,
    ...(avatar.variation_urls || []).filter((u) => u !== avatar.base_url),
  ]
  const variantLabels = ['POLISHED', 'REALISTIC', 'IDEALIZED']

  function handleSelectVariant(url) {
    if (url === selectedUrl) return
    setSelectedUrl(url)
    const variantIdx = allVariants.indexOf(url)
    const vibe = variantLabels[variantIdx] ?? null
    // Persist to backend in background, without blocking the UI
    api.patch('/api/v1/users/me/avatar/select', { base_url: url, vibe })
      .then(({ data }) => { if (data.user) updateUser(data.user) })
      .catch((e) => console.error('Failed to persist avatar selection', e))
  }

  if (mode === 'quick') {
    return <QuickRegenerate avatar={avatar} onBack={() => switchMode(null)} />
  }

  if (mode === 'edit') {
    return <EditDetails avatar={avatar} onBack={() => switchMode(null)} />
  }

  // Put selected in center, others flank
  const others = allVariants.filter((u) => u !== selectedUrl)
  const displayOrder = [others[0] ?? selectedUrl, selectedUrl, others[1] ?? others[0] ?? selectedUrl]

  // Hub
  return (
    <div className={styles.page}>
      <div className={styles.topBar}>
        <BackLink to="/profile" className={styles.backBtn}>Profile</BackLink>
        <span className={styles.stepIndicator}>YOUR AVATAR</span>
        <div className={styles.topBarSpacer} />
      </div>
      <div className={styles.hubWrap}>
          {/* Variant carousel: the selected one always in the centre */}
          <p className={styles.variantCount}>{allVariants.length} VARIATIONS GENERATED</p>
          <div className={styles.variantCarousel}>
            {displayOrder.map((url, i) => {
              const isCenter = i === 1
              const originalIdx = allVariants.indexOf(url)
              return (
                <button
                  key={`${url}-${i}`}
                  type="button"
                  className={`${styles.hubThumb} ${isCenter ? styles.hubThumbCenter : styles.hubThumbSide}`}
                  onClick={() => handleSelectVariant(url)}
                >
                  <img src={url} alt={`Avatar ${originalIdx + 1}`} className={styles.hubThumbImg} />
                  {isCenter && <span className={styles.hubCheck}>✓</span>}
                  <span className={styles.hubThumbLabel}>{variantLabels[originalIdx] ?? `OPTION ${originalIdx + 1}`}</span>
                </button>
              )
            })}
          </div>
          <hr className={styles.hubDivider} />
      </div>

      {/* Numbered option cards */}
      <div className={styles.hubOptions}>
        <button
          type="button"
          className={`${styles.hubOptionCard} ${styles.hubOptionCardActive}`}
          onClick={() => switchMode('quick')}
        >
          <span className={styles.hubOptionNum}>01</span>
          <p className={styles.hubOptionTitle}>QUICK REGENERATE</p>
          <p className={styles.hubOptionDesc}>Same settings, new generation</p>
          <hr className={styles.hubOptionDivider} />
          <span className={styles.hubOptionMeta}>NO CHANGES NEEDED</span>
        </button>

        <button
          type="button"
          className={styles.hubOptionCard}
          onClick={() => switchMode('edit')}
        >
          <span className={styles.hubOptionNum}>02</span>
          <p className={styles.hubOptionTitle}>EDIT DETAILS</p>
          <p className={styles.hubOptionDesc}>Adjust a specific feature or fit</p>
          <hr className={styles.hubOptionDivider} />
          <span className={styles.hubOptionMeta}>CHANGE SOMETHING SPECIFIC</span>
        </button>

        <button
          type="button"
          className={styles.hubOptionCard}
          onClick={() => { window.scrollTo(0, 0); onStartBuild && onStartBuild() }}
        >
          <span className={styles.hubOptionNum}>03</span>
          <p className={styles.hubOptionTitle}>START FRESH</p>
          <p className={styles.hubOptionDesc}>Upload new photos, rebuild from scratch</p>
          <hr className={styles.hubOptionDivider} />
          <span className={styles.hubOptionMeta}>~3 MINUTES</span>
        </button>
      </div>
    </div>
  )
}

// ─── Quick Regenerate ─────────────────────────────────────────────────────────

function QuickRegenerate({ avatar, onBack }) {
  const navigate = useNavigate()
  const updateUser = useStore((s) => s.updateUser)
  const [feedback, setFeedback] = useState('')
  const [extraFiles, setExtraFiles] = useState([null, null, null])
  const [extraPreviews, setExtraPreviews] = useState([null, null, null])
  const extraRefs = [useRef(null), useRef(null), useRef(null)]
  const [generating, setGenerating] = useState(false)
  const [uploadingExtras, setUploadingExtras] = useState(false)
  const [error, setError] = useState('')
  const [variations, setVariations] = useState([])
  const [generationPrompt, setGenerationPrompt] = useState('')
  const [selectedIdx, setSelectedIdx] = useState(null)
  const [showSatisfaction, setShowSatisfaction] = useState(false)
  const [saving, setSaving] = useState(false)

  function handleExtraFileChange(i, file) {
    if (!file) return
    const files = [...extraFiles]; files[i] = file
    const previews = [...extraPreviews]; previews[i] = URL.createObjectURL(file)
    setExtraFiles(files); setExtraPreviews(previews)
  }

  async function handleGenerate() {
    setGenerating(true)
    setError('')
    let photoUrls = avatar.variation_urls?.length ? [] : []
    // Use the generation prompt as seed for previous_prompt, no new photo analysis
    // We'll just pass the saved appearance/fit/prefs and existing photo data

    // Upload any extra photos first
    if (extraFiles.some(Boolean)) {
      setUploadingExtras(true)
      try {
        const fd = new FormData()
        extraFiles.forEach((f, i) => { if (f) fd.append(`extra_${i}`, f) })
        const { data } = await api.post('/api/v1/users/me/avatar/upload-refs', fd, { headers: { 'Content-Type': 'multipart/form-data' } })
        photoUrls = data.data.photo_urls
      } catch { setError('Photo upload failed.'); setGenerating(false); setUploadingExtras(false); return }
      setUploadingExtras(false)
    }

    try {
      const { data } = await api.post('/api/v1/users/me/avatar/generate', {
        photo_urls: photoUrls,
        appearance: avatar.appearance,
        fit_profile: avatar.fit_profile,
        preferences: avatar.preferences,
        feedback: feedback.trim() || null,
        previous_prompt: avatar.generation_prompt || null,
      })
      setVariations(data.data.variation_urls)
      setGenerationPrompt(data.data.generation_prompt)
    } catch (err) {
      setError(err.response?.data?.detail || 'Generation failed.')
    } finally {
      setGenerating(false)
    }
  }

  async function handleSave() {
    if (selectedIdx === null) return
    setSaving(true)
    try {
      const { data } = await api.patch('/api/v1/users/me/avatar/save', {
        chosen_url: variations[selectedIdx],
        variation_urls: variations,
        generation_prompt: generationPrompt,
        fit_profile: avatar.fit_profile,
        appearance: avatar.appearance,
        preferences: avatar.preferences,
      })
      updateUser({ avatar: { ...avatar, base_url: data.data.base_url } })
      navigate('/profile')
    } catch (err) {
      setError(err.response?.data?.detail || 'Save failed.')
    } finally {
      setSaving(false)
    }
  }

  if (generating) return <LoadingScreen />

  return (
    <div className={styles.page}>
      <div className={styles.topBar}>
        <BackLink onClick={onBack} className={styles.backBtn}>Back</BackLink>
        <span className={styles.stepIndicator}>QUICK REGENERATE</span>
        <div className={styles.topBarSpacer} />
      </div>
      <div className={styles.content}>
        <div className={styles.stepWrap}>
          {variations.length === 0 ? (
            <>
              <h1 className={styles.heading}>Quick regenerate</h1>
              <p className={styles.subheading}>Keep everything the same, just try again. Optionally add new photos or feedback.</p>

              <div className={styles.prefSection}>
                <p className={styles.prefSectionLabel}>ADD NEW PHOTOS</p>
                <p className={styles.extraPhotosSubtext}>Optional. Close-up face shots work best.</p>
                <p className={styles.photoTips}>
                  Tips for better results:<br />
                  Close-up face shot, looking directly at camera<br />
                  No sunglasses, good even lighting<br />
                  Multiple angles help: front, slight side
                </p>
                <div className={styles.uploadZonesRow}>
                  {[0, 1, 2].map((i) => (
                    <ExtraUploadZone key={i} label={`PHOTO ${i + 1}`} preview={extraPreviews[i]} inputRef={extraRefs[i]} onChange={(f) => handleExtraFileChange(i, f)} />
                  ))}
                </div>
              </div>

              <div className={styles.prefSection}>
                <p className={styles.prefSectionLabel}>FEEDBACK</p>
                <textarea
                  className={styles.feedbackTextarea}
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="Optional, for example 'make the hair darker' or 'I look too stiff'"
                  rows={3}
                />
              </div>

              {error && <p className={styles.errorMsg}>{error}</p>}
              <div className={styles.btnRow}>
                <button className={styles.btnPrimary} onClick={handleGenerate} type="button" disabled={uploadingExtras}>
                  {uploadingExtras ? 'Uploading...' : 'Regenerate'}
                </button>
                <button className={styles.cancelLink} onClick={onBack} type="button">Cancel</button>
              </div>
            </>
          ) : (
            <>
              <h1 className={styles.heading}>Choose your avatar</h1>
              <p className={styles.subheading}>Select the one that looks most like you.</p>
              <div className={styles.variationsRow}>
                {variations.map((url, i) => (
                  <button key={url} type="button" className={`${styles.variationCard} ${selectedIdx === i ? styles.variationCardSelected : ''}`} onClick={() => { setSelectedIdx(i); setShowSatisfaction(true) }}>
                    <img src={url} alt={`Variation ${i + 1}`} className={styles.variationImg} />
                  </button>
                ))}
              </div>
              {showSatisfaction && (
                <div className={styles.satisfactionGate}>
                  <p className={styles.satisfactionQuestion}>Happy with this?</p>
                  <div className={styles.satisfactionActions}>
                    <button className={styles.btnPrimary} onClick={handleSave} type="button" disabled={saving}>{saving ? 'Saving...' : 'Yes, save my avatar'}</button>
                    <button className={styles.btnGhost} onClick={() => { setVariations([]); setSelectedIdx(null); setShowSatisfaction(false) }} type="button">Try again</button>
                  </div>
                </div>
              )}
              {error && <p className={styles.errorMsg}>{error}</p>}
            </>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Edit Details ─────────────────────────────────────────────────────────────

function EditDetails({ avatar, onBack }) {
  const navigate = useNavigate()
  const heightUnit = useHeightUnit()
  const updateUser = useStore((s) => s.updateUser)
  const saved = avatar.appearance || {}
  const savedFit = avatar.fit_profile || {}
  const savedPrefs = avatar.preferences || {}

  // Appearance fields
  const [hairColor, setHairColor] = useState(saved.hair_color || '')
  const [hairStyle, setHairStyle] = useState([saved.hair_texture, saved.hair_length].filter(Boolean).join(', '))
  const [hijab, setHijab] = useState(saved.hijab || false)

  // Fit profile
  const [fit, setFit] = useState({
    shirt_size: savedFit.shirt_size || '',
    waist_size: savedFit.waist_size || '',
    dress_size: savedFit.dress_size || '',
    height: savedFit.height || '',
    inseam: savedFit.inseam || '',
  })

  // Vibe + makeup
  const [vibe, setVibe] = useState(savedPrefs.vibe || '')
  const [makeup, setMakeup] = useState(savedPrefs.makeup || '')

  // Features
  const [glasses, setGlasses] = useState((savedPrefs.features_to_preserve || []).includes('glasses'))
  const [tattoos, setTattoos] = useState((savedPrefs.features_to_preserve || []).includes('tattoos'))
  const [piercings, setPiercings] = useState((savedPrefs.features_to_preserve || []).includes('piercings'))

  const [generating, setGenerating] = useState(false)
  const [error, setError] = useState('')
  const [variations, setVariations] = useState([])
  const [generationPrompt, setGenerationPrompt] = useState('')
  const [selectedIdx, setSelectedIdx] = useState(null)
  const [showSatisfaction, setShowSatisfaction] = useState(false)
  const [saving, setSaving] = useState(false)

  function toggleFit(field, value) {
    setFit((p) => ({ ...p, [field]: p[field] === value ? '' : value }))
  }

  async function handleGenerate() {
    setGenerating(true)
    setError('')
    const featuresPreserve = []
    if (glasses) featuresPreserve.push('glasses')
    if (tattoos) featuresPreserve.push('tattoos')
    if (piercings) featuresPreserve.push('piercings')

    const hairParts = hairStyle.split(',').map((s) => s.trim())
    const newAppearance = {
      ...saved,
      hair_color: hairColor,
      hair_texture: hairParts[0] || saved.hair_texture || '',
      hair_length: hairParts[1] || saved.hair_length || '',
      hijab,
    }
    const newPreferences = { ...savedPrefs, vibe, makeup, features_to_preserve: featuresPreserve }

    try {
      const { data } = await api.post('/api/v1/users/me/avatar/generate', {
        photo_urls: [],
        appearance: newAppearance,
        fit_profile: fit,
        preferences: newPreferences,
        feedback: null,
        previous_prompt: avatar.generation_prompt || null,
      })
      setVariations(data.data.variation_urls)
      setGenerationPrompt(data.data.generation_prompt)
    } catch (err) {
      setError(err.response?.data?.detail || 'Generation failed.')
    } finally {
      setGenerating(false)
    }
  }

  async function handleSave() {
    if (selectedIdx === null) return
    setSaving(true)
    const featuresPreserve = []
    if (glasses) featuresPreserve.push('glasses')
    if (tattoos) featuresPreserve.push('tattoos')
    if (piercings) featuresPreserve.push('piercings')
    const hairParts = hairStyle.split(',').map((s) => s.trim())
    const newAppearance = { ...saved, hair_color: hairColor, hair_texture: hairParts[0] || '', hair_length: hairParts[1] || '', hijab }
    const newPreferences = { ...savedPrefs, vibe, makeup, features_to_preserve: featuresPreserve }

    try {
      const { data } = await api.patch('/api/v1/users/me/avatar/save', {
        chosen_url: variations[selectedIdx],
        variation_urls: variations,
        generation_prompt: generationPrompt,
        fit_profile: fit,
        appearance: newAppearance,
        preferences: newPreferences,
      })
      updateUser({ avatar: { ...avatar, base_url: data.data.base_url } })
      navigate('/profile')
    } catch (err) {
      setError(err.response?.data?.detail || 'Save failed.')
    } finally {
      setSaving(false)
    }
  }

  if (generating) return <LoadingScreen />

  if (variations.length > 0) {
    return (
      <div className={styles.page}>
        <div className={styles.topBar}>
          <BackLink onClick={() => setVariations([])} className={styles.backBtn}>Back</BackLink>
          <span className={styles.stepIndicator}>CHOOSE YOUR AVATAR</span>
          <div className={styles.topBarSpacer} />
        </div>
        <div className={styles.content}>
          <div className={styles.stepWrap}>
            <h1 className={styles.heading}>Choose your avatar</h1>
            <p className={styles.subheading}>Select the one that looks most like you.</p>
            <div className={styles.variationsRow}>
              {variations.map((url, i) => (
                <button key={url} type="button" className={`${styles.variationCard} ${selectedIdx === i ? styles.variationCardSelected : ''}`} onClick={() => { setSelectedIdx(i); setShowSatisfaction(true) }}>
                  <img src={url} alt={`Variation ${i + 1}`} className={styles.variationImg} />
                </button>
              ))}
            </div>
            {showSatisfaction && (
              <div className={styles.satisfactionGate}>
                <p className={styles.satisfactionQuestion}>Happy with this?</p>
                <div className={styles.satisfactionActions}>
                  <button className={styles.btnPrimary} onClick={handleSave} type="button" disabled={saving}>{saving ? 'Saving...' : 'Yes, save my avatar'}</button>
                  <button className={styles.btnGhost} onClick={() => { setVariations([]); setSelectedIdx(null); setShowSatisfaction(false) }} type="button">Try again</button>
                </div>
              </div>
            )}
            {error && <p className={styles.errorMsg}>{error}</p>}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <div className={styles.topBar}>
        <BackLink onClick={onBack} className={styles.backBtn}>Back</BackLink>
        <span className={styles.stepIndicator}>EDIT DETAILS</span>
        <div className={styles.topBarSpacer} />
      </div>
      <div className={styles.content}>
        <div className={styles.stepWrap}>
          <h1 className={styles.heading}>Edit your details</h1>
          <p className={styles.subheading}>Change something specific and regenerate.</p>

          {/* Hair */}
          <div className={styles.prefSection}>
            <p className={styles.prefSectionLabel}>Hair</p>
            <div className={styles.prefFieldRow}>
              <div className={styles.prefField}>
                <label className={styles.prefFieldLabel}>Hair color</label>
                <input className={styles.prefInput} value={hairColor} onChange={(e) => setHairColor(e.target.value)} placeholder="e.g. dark brown" />
              </div>
              <div className={styles.prefField}>
                <label className={styles.prefFieldLabel}>Hair style</label>
                <input className={styles.prefInput} value={hairStyle} onChange={(e) => setHairStyle(e.target.value)} placeholder="e.g. wavy, shoulder-length" />
              </div>
            </div>
            <label className={styles.toggleRow}>
              <span className={styles.toggleLabel}>Head covering</span>
              <button type="button" className={`${styles.toggleBtn} ${hijab ? styles.toggleBtnOn : ''}`} onClick={() => setHijab((v) => !v)} aria-pressed={hijab}>
                <span className={styles.toggleKnob} />
              </button>
            </label>
          </div>

          {/* Fit profile */}
          <div className={styles.prefSection}>
            <p className={styles.prefSectionLabel}>FIT PROFILE</p>
            <div className={styles.fitSections}>
              {Object.entries(FIT_OPTIONS).map(([field, options]) => (
                <div key={field} className={styles.fitSection}>
                  <div className={styles.fitSectionHead}>
              <p className={styles.fitSectionLabel}>{FIT_LABELS[field]}</p>
              {FIT_HINTS[field] && <p className={styles.fitSectionHint}>{fitHint(field, heightUnit)}</p>}
            </div>
                  <div className={styles.pillGroup}>
                    {options.map((opt) => (
                      <button key={opt} type="button" className={`${styles.pill} ${fit[field] === opt ? styles.pillActive : ''}`} onClick={() => toggleFit(field, opt)}>{field === 'height' ? heightLabel(opt, heightUnit) : opt}</button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Vibe */}
          <div className={styles.prefSection}>
            <p className={styles.prefSectionLabel}>How polished</p>
            <div className={styles.vibeOptions}>
              {VIBE_OPTIONS.map((opt) => (
                <button key={opt.value} type="button" className={`${styles.vibeOption} ${vibe === opt.value ? styles.vibeOptionActive : ''}`} onClick={() => setVibe(opt.value)}>
                  <span className={styles.vibeOptionLabel}>{opt.label}</span>
                  <span className={styles.vibeOptionDesc}>{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Makeup */}
          <div className={styles.prefSection}>
            <p className={styles.prefSectionLabel}>Makeup</p>
            <div className={styles.pillGroup}>
              {MAKEUP_OPTIONS.map((opt) => (
                <button key={opt.value} type="button" className={`${styles.pill} ${makeup === opt.value ? styles.pillActive : ''}`} onClick={() => setMakeup(makeup === opt.value ? '' : opt.value)}>{opt.label}</button>
              ))}
            </div>
          </div>

          {/* Features */}
          <div className={styles.prefSection}>
            <p className={styles.prefSectionLabel}>Always keep</p>
            <div className={styles.checkboxGroup}>
              <label className={styles.checkboxRow}><input type="checkbox" checked={glasses} onChange={(e) => setGlasses(e.target.checked)} className={styles.checkbox} /><span className={styles.checkboxLabel}>Glasses</span></label>
              <label className={styles.checkboxRow}><input type="checkbox" checked={tattoos} onChange={(e) => setTattoos(e.target.checked)} className={styles.checkbox} /><span className={styles.checkboxLabel}>Visible tattoos</span></label>
              <label className={styles.checkboxRow}><input type="checkbox" checked={piercings} onChange={(e) => setPiercings(e.target.checked)} className={styles.checkbox} /><span className={styles.checkboxLabel}>Piercings</span></label>
            </div>
          </div>

          {error && <p className={styles.errorMsg}>{error}</p>}
          <div className={styles.btnRow}>
            <button className={styles.btnPrimary} onClick={handleGenerate} type="button" disabled={!vibe}>
              Regenerate with changes
            </button>
            <button className={styles.cancelLink} onClick={onBack} type="button">Cancel</button>
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Step 1: Photo Upload ─────────────────────────────────────────────────────

function UploadZone({ label, hint, preview, inputRef, onChange }) {
  return (
    <div className={styles.uploadZoneWrap}>
      <div
        className={`${styles.uploadZone} ${preview ? styles.uploadZoneHasImage : ''}`}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}
        aria-label={`Upload ${label} photo`}
      >
        {preview ? (
          <img src={preview} alt={label} className={styles.uploadZonePreview} />
        ) : (
          <span className={styles.uploadZonePlaceholder}>+</span>
        )}
        <input
          ref={inputRef}
          type="file"
          accept={IMAGE_ACCEPT}
          className={styles.hiddenInput}
          onChange={(e) => { const f = e.target.files?.[0]; if (f) normalizeImage(f).then(onChange).catch(() => onChange(null)) }}
        />
      </div>
      <span className={styles.uploadZoneLabel}>{label}</span>
      <span className={styles.uploadZoneHint}>{hint}</span>
    </div>
  )
}

function StepUpload({ onNext }) {
  const [photos, setPhotos] = useState({ front: null, angle: null, side: null })
  const [previews, setPreviews] = useState({ front: null, angle: null, side: null })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const frontRef = useRef(null)
  const angleRef = useRef(null)
  const sideRef = useRef(null)

  function handleFileChange(slot, file) {
    if (!file) return
    setPhotos((p) => ({ ...p, [slot]: file }))
    setPreviews((p) => ({ ...p, [slot]: URL.createObjectURL(file) }))
  }

  async function handleAnalyse() {
    if (!photos.front) return
    setLoading(true)
    setError('')
    try {
      const fd = new FormData()
      fd.append('front', photos.front)
      if (photos.angle) fd.append('angle', photos.angle)
      if (photos.side) fd.append('side', photos.side)

      const { data } = await api.post('/api/v1/users/me/avatar/analyse', fd)
      onNext(data.data)
    } catch (err) {
      console.error('Avatar analyse error:', err)
      setError(err.response?.data?.detail || err.message || 'Analysis failed. Check your connection and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <StepLayout
      step={1}
      title={<>Let&apos;s build <em>your avatar.</em></>}
      body={
        <>
          <p>One photo is enough. Two or three from different angles make it look more like you.</p>
          <ul className={styles.tips}>
            <li>Stand facing the camera, head to toe if you can</li>
            <li>Soft, even light, no sunglasses</li>
            <li>Plain background, nobody else in the photo</li>
          </ul>
        </>
      }
    >
      <div className={styles.uploadZonesRow}>
        <UploadZone label="Front" hint="Needed" preview={previews.front} inputRef={frontRef} onChange={(f) => handleFileChange('front', f)} />
        <UploadZone label="Three-quarter" hint="Optional" preview={previews.angle} inputRef={angleRef} onChange={(f) => handleFileChange('angle', f)} />
        <UploadZone label="Side" hint="Optional" preview={previews.side} inputRef={sideRef} onChange={(f) => handleFileChange('side', f)} />
      </div>

      {error && <p className={styles.errorMsg}>{error}</p>}

      <div className={styles.actions}>
        <button className={styles.btnPrimary} onClick={handleAnalyse} type="button" disabled={!photos.front || loading}>
          {loading ? 'Reading your photos...' : 'Continue'}
        </button>
      </div>
    </StepLayout>
  )
}

// ─── Step 2: Confirm appearance ───────────────────────────────────────────────

const CONFIRM_CARDS = [
  { key: 'hair', label: 'Hair', getValue: (a) => [a.hair_color, a.hair_texture, a.hair_length].filter(Boolean).join(', ') },
  { key: 'skin_tone', label: 'Skin tone', getValue: (a) => a.skin_tone },
  { key: 'body_silhouette', label: 'Body shape', getValue: (a) => a.body_silhouette },
  { key: 'face_shape', label: 'Face shape', getValue: (a) => a.face_shape },
  { key: 'notable_features', label: 'Notable features', getValue: (a) => a.notable_features },
]

function ConfirmCard({ label, value, confirmed, onConfirm, onEdit }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)

  function handleSave() {
    if (draft.trim()) {
      onEdit(draft.trim())
      setEditing(false)
    }
  }

  return (
    <div className={`${styles.confirmCard} ${confirmed ? styles.confirmCardDone : ''}`}>
      <p className={styles.confirmCardLabel}>{label}</p>
      {editing ? (
        <div className={styles.confirmCardEditRow}>
          <input className={styles.confirmCardInput} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && handleSave()} autoFocus />
          <button className={styles.confirmCardSave} onClick={handleSave} type="button">Save</button>
        </div>
      ) : (
        <p className={styles.confirmCardValue}>{value}</p>
      )}
      {!confirmed && !editing && (
        <div className={styles.confirmCardActions}>
          <button className={styles.confirmCardBtnConfirm} onClick={onConfirm} type="button">Looks right</button>
          <button className={styles.confirmCardBtnEdit} onClick={() => { setDraft(value); setEditing(true) }} type="button">Edit</button>
        </div>
      )}
      {confirmed && (
        <p className={styles.confirmCardCheck}>
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
          Confirmed
        </p>
      )}
    </div>
  )
}

function StepConfirm({ analysis, saved, onDraft, onNext }) {
  const initialValues = CONFIRM_CARDS.reduce((acc, card) => {
    acc[card.key] = analysis ? card.getValue(analysis) : ''
    return acc
  }, {})

  const [values, setValues] = useState(saved?.values || initialValues)
  const [confirmed, setConfirmed] = useState(saved?.confirmed || {})
  useEffect(() => { onDraft?.({ values, confirmed }) }, [values, confirmed]) // eslint-disable-line react-hooks/exhaustive-deps
  const allConfirmed = CONFIRM_CARDS.every((c) => confirmed[c.key])

  function handleEdit(key, newVal) {
    setValues((p) => ({ ...p, [key]: newVal }))
    setConfirmed((p) => ({ ...p, [key]: false }))
  }

  function handleContinue() {
    const hairParts = (values.hair || '').split(',').map((s) => s.trim())
    onNext({
      hair_color: hairParts[0] || '',
      hair_texture: hairParts[1] || '',
      hair_length: hairParts[2] || '',
      skin_tone: values.skin_tone || '',
      face_shape: values.face_shape || '',
      body_silhouette: values.body_silhouette || '',
      notable_features: values.notable_features || '',
      hijab: false,
    })
  }

  return (
    <StepLayout
      step={2}
      title={<>Is this <em>you?</em></>}
      body={<p>Here&apos;s what PACK read from your photos. Confirm each one, or change anything that&apos;s off.</p>}
    >
      <div className={styles.confirmCardsGrid}>
        {CONFIRM_CARDS.map((card) => (
          <ConfirmCard
            key={card.key}
            label={card.label}
            value={values[card.key] || ''}
            confirmed={!!confirmed[card.key]}
            onConfirm={() => setConfirmed((p) => ({ ...p, [card.key]: true }))}
            onEdit={(v) => handleEdit(card.key, v)}
          />
        ))}
      </div>
      <div className={styles.actions}>
        <button
          className={styles.btnPrimary}
          onClick={handleContinue}
          type="button"
          disabled={!allConfirmed}
          aria-describedby={allConfirmed ? undefined : 'confirm-hint'}
          title={allConfirmed ? undefined : 'Confirm each one by clicking Looks right'}
        >
          Continue
        </button>
        {!allConfirmed && (
          <p id="confirm-hint" className={styles.actionHint}>
            Confirm each one with Looks right to continue. {CONFIRM_CARDS.filter((c) => confirmed[c.key]).length} of {CONFIRM_CARDS.length} done.
          </p>
        )}
      </div>
    </StepLayout>
  )
}

// ─── Step 3: Fit Profile ──────────────────────────────────────────────────────

const FIT_OPTIONS = {
  shirt_size: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
  waist_size: ['24', '26', '28', '30', '32', '34', '36+'],
  dress_size: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
  height: ["Under 5'2", "5'2–5'5", "5'5–5'8", "5'8–5'11", "6'+"],
  inseam: ['Short', 'Regular', 'Long'],
}
const FIT_LABELS = { shirt_size: 'Shirt size', waist_size: 'Trouser waist', dress_size: 'Dress size', height: 'Height', inseam: 'Inseam' }
// How to measure the ones people often don't know offhand
const FIT_HINTS = {
  waist_size: 'Measure around your natural waist, just above your belly button, in inches. Or use the waist size on jeans that fit you well. 28 is about 71 cm.',
  height: 'Stand straight against a wall without shoes, and measure from the floor to the top of your head. 5\'5 is about 165 cm.',
  inseam: 'Measure the inside of your leg, from the top of your inner thigh down to your ankle bone. Short is under 30 inches (76 cm), regular is 30 to 32, long is 33 or more.',
}

// The height hint gives the conversion the other way round in centimetres
function fitHint(field, heightUnit) {
  if (field === 'height' && heightUnit === 'cm') {
    return 'Stand straight against a wall without shoes, and measure from the floor to the top of your head.'
  }
  return FIT_HINTS[field]
}

function StepFitProfile({ saved, onDraft, onNext }) {
  const heightUnit = useHeightUnit()
  const [fit, setFit] = useState({ shirt_size: '', waist_size: '', dress_size: '', height: '', inseam: '', ...(saved || {}) })
  useEffect(() => { onDraft?.(fit) }, [fit]) // eslint-disable-line react-hooks/exhaustive-deps
  function toggle(field, value) {
    setFit((p) => ({ ...p, [field]: p[field] === value ? '' : value }))
  }
  return (
    <StepLayout
      step={3}
      title={<>Your <em>fit.</em></>}
      body={<p>Like a tailor would ask. It helps your avatar get your proportions right. Skip anything you&apos;re not sure of.</p>}
    >
      <div className={styles.fitSections}>
        {Object.entries(FIT_OPTIONS).map(([field, options]) => (
          <div key={field} className={styles.fitSection}>
            <div className={styles.fitSectionHead}>
              <p className={styles.fitSectionLabel}>{FIT_LABELS[field]}</p>
              {FIT_HINTS[field] && <p className={styles.fitSectionHint}>{fitHint(field, heightUnit)}</p>}
            </div>
            <div className={styles.pillGroup}>
              {options.map((opt) => (
                <button key={opt} type="button" className={`${styles.pill} ${fit[field] === opt ? styles.pillActive : ''}`} onClick={() => toggle(field, opt)}>{field === 'height' ? heightLabel(opt, heightUnit) : opt}</button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className={styles.actions}>
        <button className={styles.btnPrimary} onClick={() => onNext(fit)} type="button">Continue</button>
      </div>
    </StepLayout>
  )
}

// ─── Step 4: Base outfit ─────────────────────────────────────────────────────

// What the avatar wears underneath every look. Keys match BASE_OUTFITS in
// backend/app/services/claude_service.py, which turns them into the image prompt.
const BASE = (name) => `/avatar/base/${name}.webp`
const OUTFIT_GROUPS = [
  {
    key: 'women',
    label: 'Womenswear',
    options: [
      { key: 'sports_bra_shorts', label: 'Sports bra and shorts', note: 'Shows your shape most clearly', pieces: [BASE('w_sports_bra'), BASE('w_bike_shorts')] },
      { key: 'top_shorts', label: 'Fitted top and shorts', note: 'Close-fitting, more covered', pieces: [BASE('w_fitted_top'), BASE('w_bike_shorts')] },
      { key: 'top_white_jeans', label: 'Fitted top and white jeans', note: 'Fully covered, the classic', pieces: [BASE('w_fitted_top'), BASE('w_white_jeans')] },
    ],
  },
  {
    key: 'men',
    label: 'Menswear',
    options: [
      { key: 'tee_shorts', label: 'T-shirt and shorts', note: 'Relaxed, shows your build', pieces: [BASE('m_tee'), BASE('m_shorts')] },
      { key: 'tank_shorts', label: 'Tank top and shorts', note: 'Shows your shape most clearly', pieces: [BASE('m_tank'), BASE('m_shorts')] },
      { key: 'tee_jeans', label: 'T-shirt and jeans', note: 'Fully covered, the classic', pieces: [BASE('m_tee'), BASE('m_jeans')] },
    ],
  },
]
const DEFAULT_OUTFIT = 'top_white_jeans'

function StepBaseOutfit({ value, onDraft, onNext }) {
  // Menswear first for men; everyone else starts on womenswear and can switch
  const gender = useStore((s) => s.user?.preferences?.gender)
  const [outfit, setOutfit] = useState(value || (gender === 'man' ? 'tee_jeans' : DEFAULT_OUTFIT))
  useEffect(() => { onDraft?.(outfit) }, [outfit]) // eslint-disable-line react-hooks/exhaustive-deps
  const startGroup = OUTFIT_GROUPS.find((g) => g.options.some((o) => o.key === outfit))?.key || 'women'
  const [group, setGroup] = useState(startGroup)
  const options = OUTFIT_GROUPS.find((g) => g.key === group).options

  return (
    <StepLayout
      step={4}
      title={<>What you wear <em>underneath.</em></>}
      body={
        <p>
          Your avatar wears this base outfit, and every look is dressed over it. The closer it
          fits, the better PACK can show how clothes sit on you. Choose what you&apos;re
          comfortable with.
        </p>
      }
    >
      <div className={styles.outfitTabs} role="tablist" aria-label="Base outfit style">
        {OUTFIT_GROUPS.map((g) => (
          <button
            key={g.key}
            type="button"
            role="tab"
            aria-selected={group === g.key}
            className={group === g.key ? styles.outfitTabOn : styles.outfitTab}
            onClick={() => setGroup(g.key)}
          >
            {g.label}
          </button>
        ))}
      </div>

      <div className={styles.outfitGrid} role="radiogroup" aria-label="Base outfit">
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={outfit === o.key}
            className={outfit === o.key ? styles.outfitCardOn : styles.outfitCard}
            onClick={() => setOutfit(o.key)}
          >
            <span className={styles.outfitPieces} aria-hidden="true">
              {o.pieces.map((src) => <img key={src} src={src} alt="" />)}
            </span>
            <span className={styles.outfitLabel}>{o.label}</span>
            <span className={styles.outfitNote}>{o.note}</span>
          </button>
        ))}
      </div>

      <div className={styles.actions}>
        <button className={styles.btnPrimary} onClick={() => onNext(outfit)} type="button">Continue</button>
      </div>
    </StepLayout>
  )
}

// ─── Step 5: Style ───────────────────────────────────────────────────────────

const VIBE_OPTIONS = [
  { value: 'realistic', label: 'Realistic', desc: 'Exactly like my photos' },
  { value: 'polished', label: 'Polished', desc: 'Still me, slightly editorial' },
  { value: 'idealized', label: 'Idealised', desc: 'My best self, fashion week ready' },
]
const MAKEUP_OPTIONS = [
  { value: 'no_makeup', label: 'No makeup' },
  { value: 'everyday', label: 'Everyday, light' },
  { value: 'full_glam', label: 'Full glam' },
  { value: 'match_photos', label: 'Match my photos' },
]

// Hair was confirmed on "Is this you?", so it isn't asked again here
function StepPreferences({ appearance, saved, onDraft, onNext }) {
  const hairColor = appearance?.hair_color || ''
  const hairStyle = [appearance?.hair_texture, appearance?.hair_length].filter(Boolean).join(', ')
  const [hijab, setHijab] = useState(saved?.hijab ?? false)
  const [glasses, setGlasses] = useState(saved?.glasses ?? false)
  const [tattoos, setTattoos] = useState(saved?.tattoos ?? false)
  const [tattooDescription, setTattooDescription] = useState(saved?.tattooDescription ?? '')
  const [piercings, setPiercings] = useState(saved?.piercings ?? false)
  const [otherFeatures, setOtherFeatures] = useState(saved?.otherFeatures ?? '')
  const [vibe, setVibe] = useState(saved?.vibe ?? '')
  const [makeup, setMakeup] = useState(saved?.makeup ?? '')
  useEffect(() => {
    onDraft?.({ hijab, glasses, tattoos, tattooDescription, piercings, otherFeatures, vibe, makeup })
  }, [hijab, glasses, tattoos, tattooDescription, piercings, otherFeatures, vibe, makeup]) // eslint-disable-line react-hooks/exhaustive-deps

  function handleBuild() {
    const featuresPreserve = []
    if (glasses) featuresPreserve.push('glasses')
    if (tattoos) featuresPreserve.push('tattoos')
    if (piercings) featuresPreserve.push('piercings')
    if (otherFeatures.trim()) featuresPreserve.push(otherFeatures.trim())
    onNext({ hair_color_override: hairColor, hair_style_override: hairStyle, hijab, glasses, tattoos, tattoo_description: tattooDescription, piercings, other_features: otherFeatures, features_to_preserve: featuresPreserve, vibe, makeup })
  }

  return (
    <StepLayout
      step={5}
      title={<>Make it <em>yours.</em></>}
      body={<p>Your avatar stays true to you. Choose how polished it looks, and what it should always keep.</p>}
    >

      <div className={styles.prefSection}>
        <p className={styles.prefSectionLabel}>HAIR</p>
        <label className={styles.toggleRow}>
          <span className={styles.toggleLabel}>I wear hijab</span>
          <button type="button" className={`${styles.toggleBtn} ${hijab ? styles.toggleBtnOn : ''}`} onClick={() => setHijab((v) => !v)} aria-pressed={hijab}>
            <span className={styles.toggleKnob} />
          </button>
        </label>
      </div>

      <div className={styles.prefSection}>
        <p className={styles.prefSectionLabel}>FEATURES TO PRESERVE</p>
        <div className={styles.checkboxGroup}>
          <label className={styles.checkboxRow}><input type="checkbox" checked={glasses} onChange={(e) => setGlasses(e.target.checked)} className={styles.checkbox} /><span className={styles.checkboxLabel}>Glasses</span></label>
          <label className={styles.checkboxRow}><input type="checkbox" checked={tattoos} onChange={(e) => setTattoos(e.target.checked)} className={styles.checkbox} /><span className={styles.checkboxLabel}>Visible tattoos</span></label>
          {tattoos && <input className={styles.prefInput} value={tattooDescription} onChange={(e) => setTattooDescription(e.target.value)} placeholder="Describe your tattoos" />}
          <label className={styles.checkboxRow}><input type="checkbox" checked={piercings} onChange={(e) => setPiercings(e.target.checked)} className={styles.checkbox} /><span className={styles.checkboxLabel}>Piercings</span></label>
        </div>
        <input className={styles.prefInput} value={otherFeatures} onChange={(e) => setOtherFeatures(e.target.value)} placeholder="Anything else to keep, like a beauty mark" />
      </div>

      <div className={styles.prefSection}>
        <p className={styles.prefSectionLabel}>AVATAR VIBE</p>
        <div className={styles.vibeOptions}>
          {VIBE_OPTIONS.map((opt) => (
            <button key={opt.value} type="button" className={`${styles.vibeOption} ${vibe === opt.value ? styles.vibeOptionActive : ''}`} onClick={() => setVibe(opt.value)}>
              <span className={styles.vibeOptionLabel}>{opt.label}</span>
              <span className={styles.vibeOptionDesc}>{opt.desc}</span>
            </button>
          ))}
        </div>
      </div>

      <div className={styles.prefSection}>
        <p className={styles.prefSectionLabel}>MAKEUP</p>
        <div className={styles.pillGroup}>
          {MAKEUP_OPTIONS.map((opt) => (
            <button key={opt.value} type="button" className={`${styles.pill} ${makeup === opt.value ? styles.pillActive : ''}`} onClick={() => setMakeup(makeup === opt.value ? '' : opt.value)}>{opt.label}</button>
          ))}
        </div>
      </div>

      <div className={styles.actions}>
        <button className={styles.btnPrimary} onClick={handleBuild} type="button" disabled={!vibe}>
          Build my avatar
        </button>
        {!vibe && <p className={styles.actionHint}>Choose how polished to continue.</p>}
      </div>
    </StepLayout>
  )
}

// ─── Step 5: Generation + selection ──────────────────────────────────────────

const LOADING_LINES = [
  'Studying your features...',
  'Calibrating proportions...',
  'Styling your base look...',
  'Almost ready...',
]

function LoadingScreen() {
  const [idx, setIdx] = useState(0)
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    const interval = setInterval(() => {
      setVisible(false)
      setTimeout(() => {
        setIdx((i) => (i + 1) % LOADING_LINES.length)
        setVisible(true)
      }, 400)
    }, 3000)
    return () => clearInterval(interval)
  }, [])

  return (
    <div className={styles.loadingScreen}>
      <p className={`${styles.loadingText} ${visible ? styles.loadingTextVisible : styles.loadingTextHidden}`}>
        {LOADING_LINES[idx]}
      </p>
    </div>
  )
}

// Small reusable upload zone for the extra photo slots
function ExtraUploadZone({ label, preview, inputRef, onChange }) {
  return (
    <div className={styles.uploadZoneWrap}>
      <div
        className={`${styles.uploadZone} ${preview ? styles.uploadZoneHasImage : ''}`}
        onClick={() => inputRef.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.click()}
        aria-label={`Upload extra photo ${label}`}
      >
        {preview
          ? <img src={preview} alt={label} className={styles.uploadZonePreview} />
          : <span className={styles.uploadZonePlaceholder}>+</span>
        }
        <input ref={inputRef} type="file" accept={IMAGE_ACCEPT} className={styles.hiddenInput} onChange={(e) => { const f = e.target.files?.[0]; if (f) normalizeImage(f).then(onChange).catch(() => onChange(null)) }} />
      </div>
      <span className={styles.uploadZoneLabel}>{label}</span>
    </div>
  )
}

function StepGenerate({ photoUrls, appearance, fitProfile, preferences, saved, onGenerated, onSaved }) {
  const fromOnboarding = useFromOnboarding()
  const navigate = useNavigate()
  const updateUser = useStore((s) => s.updateUser)

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [variations, setVariations] = useState([])
  const [generationPrompt, setGenerationPrompt] = useState('')
  const [selectedIdx, setSelectedIdx] = useState(null)

  // Active photo URLs: starts as the original, may grow with extra uploads
  const [activePhotoUrls, setActivePhotoUrls] = useState(photoUrls)

  // Regenerate flow mode: null | 'feedback' | 'doesnt_look_like_me'
  const [regenMode, setRegenMode] = useState(null)
  const [feedback, setFeedback] = useState('')
  const [previousPrompt, setPreviousPrompt] = useState('')

  // Extra photo uploads
  const [extraFiles, setExtraFiles] = useState([null, null, null])
  const [extraPreviews, setExtraPreviews] = useState([null, null, null])
  const [uploadingExtras, setUploadingExtras] = useState(false)
  const extraRefs = [useRef(null), useRef(null), useRef(null)]

  // Satisfaction gate
  const [showSatisfaction, setShowSatisfaction] = useState(false)
  const [saving, setSaving] = useState(false)

  // Generate on arrival, unless these settings already have avatars waiting: coming
  // back to this step shows the same ones instead of paying to make new ones. The ref
  // stops React's development double-run from paying for a second set.
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    if (saved?.variations?.length) {
      setVariations(saved.variations)
      setGenerationPrompt(saved.prompt || '')
      setPreviousPrompt(saved.prompt || '')
      if (saved.selectedIdx != null) {
        setSelectedIdx(saved.selectedIdx)
        setShowSatisfaction(true)
      }
      return
    }
    generate(photoUrls, null, null)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function generate(urls, feedbackText, prevPrompt) {
    setLoading(true)
    setError('')
    setVariations([])
    setSelectedIdx(null)
    setShowSatisfaction(false)
    setRegenMode(null)

    try {
      const { data } = await api.post('/api/v1/users/me/avatar/generate', {
        photo_urls: urls,
        appearance,
        fit_profile: fitProfile,
        preferences,
        feedback: feedbackText || null,
        previous_prompt: prevPrompt || null,
      })
      setVariations(data.data.variation_urls)
      setGenerationPrompt(data.data.generation_prompt)
      setPreviousPrompt(data.data.generation_prompt)
      onGenerated?.({ variations: data.data.variation_urls, prompt: data.data.generation_prompt, selectedIdx: null })
    } catch (err) {
      setError(err.response?.data?.detail || 'Generation failed. Try again.')
    } finally {
      setLoading(false)
    }
  }

  function handleSelectVariation(i) {
    setSelectedIdx(i)
    setShowSatisfaction(true)
    setRegenMode(null)
    onGenerated?.({ variations, prompt: generationPrompt, selectedIdx: i })
  }

  function handleExtraFileChange(i, file) {
    if (!file) return
    const files = [...extraFiles]
    const previews = [...extraPreviews]
    files[i] = file
    previews[i] = URL.createObjectURL(file)
    setExtraFiles(files)
    setExtraPreviews(previews)
  }

  async function handleSubmitRegen() {
    let combinedUrls = activePhotoUrls

    // Upload any extra photos first
    const hasExtras = extraFiles.some(Boolean)
    if (hasExtras) {
      setUploadingExtras(true)
      try {
        const fd = new FormData()
        extraFiles.forEach((file, i) => { if (file) fd.append(`extra_${i}`, file) })
        const { data } = await api.post('/api/v1/users/me/avatar/upload-refs', fd, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
        combinedUrls = [...activePhotoUrls, ...data.data.photo_urls].slice(0, 6)
        setActivePhotoUrls(combinedUrls)
        // Clear extra slots
        setExtraFiles([null, null, null])
        setExtraPreviews([null, null, null])
      } catch {
        setError('Failed to upload photos. Try again.')
        setUploadingExtras(false)
        return
      }
      setUploadingExtras(false)
    }

    await generate(combinedUrls, feedback.trim() || null, previousPrompt)
  }

  async function handleSave() {
    if (selectedIdx === null) return
    setSaving(true)
    try {
      const { data } = await api.patch('/api/v1/users/me/avatar/save', {
        chosen_url: variations[selectedIdx],
        variation_urls: variations,
        generation_prompt: generationPrompt,
        fit_profile: fitProfile,
        appearance,
        preferences,
      })
      updateUser({ avatar: { base_url: data.data.base_url } })
      // Saved: the draft has done its job, and Profile opens at its top again
      onSaved?.()
      forgetProfileTab()
      if (fromOnboarding) {
        // The avatar was onboarding's last step: it's finished, so Home is next
        updateUser({ onboarded: true })
        try { localStorage.removeItem('pack_onboarding_step') } catch { /* nothing to clear */ }
        api.post('/api/v1/auth/me/onboarded').catch(() => {})
        navigate('/dashboard')
      } else {
        navigate('/profile')
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Save failed. Try again.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <LoadingScreen />

  if (error && variations.length === 0) {
    return (
      <StepLayout step={6} title={<>That didn&apos;t <em>work.</em></>} body={<p className={styles.errorMsg}>{error}</p>}>
        <div className={styles.actions}>
          <button className={styles.btnPrimary} onClick={() => generate(activePhotoUrls, null, null)} type="button">Try again</button>
        </div>
      </StepLayout>
    )
  }

  const canSubmitRegen = regenMode === 'doesnt_look_like_me'
    ? extraFiles.some(Boolean) || feedback.trim()
    : feedback.trim()

  return (
    <StepLayout
      step={6}
      wide
      title={<>Choose <em>your avatar.</em></>}
      body={
        <p>
          Pick the one that looks most like you. They&apos;re all in your base outfit, the plain
          clothes every look is dressed over, so you&apos;ll see your own pieces on it once you
          start styling.
        </p>
      }
    >
      <div className={styles.variationsRow}>
        {variations.map((url, i) => (
          <button
            key={url}
            type="button"
            className={`${styles.variationCard} ${selectedIdx === i ? styles.variationCardSelected : ''}`}
            onClick={() => handleSelectVariation(i)}
          >
            <img src={url} alt={`Avatar variation ${i + 1}`} className={styles.variationImg} />
          </button>
        ))}
      </div>

      {/* Satisfaction gate */}
      {showSatisfaction && !regenMode && (
        <div className={styles.satisfactionGate}>
          <p className={styles.satisfactionQuestion}>Happy with this?</p>
          <div className={styles.satisfactionActions}>
            <button className={styles.btnPrimary} onClick={handleSave} type="button" disabled={saving}>
              {saving ? 'Saving...' : 'Yes, save my avatar'}
            </button>
            <button className={styles.btnGhost} onClick={() => { setRegenMode('feedback'); setShowSatisfaction(false); setFeedback('') }} type="button">
              Make one more change
            </button>
          </div>
        </div>
      )}

      {/* Regenerate panel */}
      {regenMode && (
        <div className={styles.feedbackWrap}>

          {/* Mode switcher */}
          <div className={styles.regenModeRow}>
            <button
              type="button"
              className={`${styles.regenModeBtn} ${regenMode === 'feedback' ? styles.regenModeBtnActive : ''}`}
              onClick={() => setRegenMode('feedback')}
            >
              Make a change
            </button>
            <button
              type="button"
              className={`${styles.regenModeBtn} ${regenMode === 'doesnt_look_like_me' ? styles.regenModeBtnActive : ''}`}
              onClick={() => setRegenMode('doesnt_look_like_me')}
            >
              This doesn't look like me
            </button>
          </div>

          {/* Extra photo upload section, shown in doesnt_look_like_me mode */}
          {regenMode === 'doesnt_look_like_me' && (
            <div className={styles.extraPhotosSection}>
              <p className={styles.feedbackLabel}>Upload clearer photos to help</p>
              <p className={styles.extraPhotosSubtext}>Close-up face shots work best. Look directly at the camera, good lighting.</p>
              <p className={styles.photoTips}>
                Tips for better results:<br />
                Close-up face shot, looking directly at camera<br />
                No sunglasses, good even lighting<br />
                Multiple angles help: front, slight side
              </p>
              <div className={styles.uploadZonesRow}>
                {[0, 1, 2].map((i) => (
                  <ExtraUploadZone
                    key={i}
                    label={`PHOTO ${i + 1}`}
                    preview={extraPreviews[i]}
                    inputRef={extraRefs[i]}
                    onChange={(f) => handleExtraFileChange(i, f)}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Feedback textarea, always shown in the regen panel */}
          <p className={styles.feedbackLabel}>
            {regenMode === 'doesnt_look_like_me' ? 'Anything else to adjust?' : 'What should we change?'}
          </p>
          <textarea
            className={styles.feedbackTextarea}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder={regenMode === 'doesnt_look_like_me'
              ? "e.g. 'make the hair darker and curlier', 'my nose is more prominent'"
              : "e.g. 'apply some everyday makeup so I don't look washed out', 'make my hair look curlier', 'I look too stiff'"
            }
            rows={3}
          />

          <button
            className={styles.btnPrimary}
            onClick={handleSubmitRegen}
            type="button"
            disabled={!canSubmitRegen || uploadingExtras}
          >
            {uploadingExtras ? 'Uploading photos...' : 'Regenerate'}
          </button>
        </div>
      )}

      {/* Initial regenerate prompt: no panel open, no satisfaction gate */}
      {!showSatisfaction && !regenMode && variations.length > 0 && (
        <div className={styles.regenPromptRow}>
          <button className={styles.btnGhost} onClick={() => { setRegenMode('feedback'); setFeedback('') }} type="button">
            Make a change
          </button>
          <button className={styles.btnGhost} onClick={() => { setRegenMode('doesnt_look_like_me'); setFeedback('') }} type="button">
            This doesn't look like me
          </button>
        </div>
      )}

      {error && <p className={styles.errorMsg}>{error}</p>}
    </StepLayout>
  )
}

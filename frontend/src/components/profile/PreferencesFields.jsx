import { useState } from 'react'
import styles from './PreferencesModal.module.css'
import ChoicePills from '../wardrobe/ChoicePills.jsx'

// How they identify. Their avatar, every look and the dashboard picture are drawn to
// match. "Prefer not to say" is an answer too: then their photos alone decide.
export const GENDERS = ['woman', 'man', 'non-binary', 'prefer not to say']

const AESTHETICS = [
  'Boho', 'Editorial', 'Minimal', 'Quiet Luxury', 'Streetwear',
  'Cottagecore', 'Business Casual', 'Y2K', 'Classic', 'Coastal',
  'Dark Academia', 'Sporty',
]
const FITS = ['Oversized', 'Relaxed', 'Tailored', 'Fitted', 'Mixed']
const DRESSES_FOR = ['Travel', 'Work', 'Casual', 'Events', 'Outdoors', 'Nights out']
const CLIMATES = [
  { value: 'cold', label: 'Always cold' },
  { value: 'depends', label: 'Depends' },
  { value: 'warm', label: 'Always warm' },
]

export const EMPTY_PREFERENCES = {
  gender: '',
  style_aesthetics: [],
  fit_preference: '',
  colors_to_avoid: [],
  dresses_for: [],
  climate_preference: '',
  stylist_notes: '',
}

export function preferencesFrom(existing) {
  return { ...EMPTY_PREFERENCES, ...(existing || {}) }
}

export function hasPreferences(p) {
  return !!(p && (p.gender || p.style_aesthetics?.length || p.fit_preference || p.colors_to_avoid?.length
    || p.dresses_for?.length || p.climate_preference || p.stylist_notes?.trim()))
}

// The style questions PACK styles and shops by. Shared by the Profile window and
// onboarding, so both ask the same things in the same way. `value` is the whole
// preferences object; `onChange` gets the next one.
// `afterGender` slots extra questions (like units, in onboarding) right after gender
export default function PreferencesFields({ value, onChange, afterGender = null }) {
  const [colorInput, setColorInput] = useState('')
  const set = (patch) => onChange({ ...value, ...patch })
  const aesthetics = value.style_aesthetics || []
  const colours = value.colors_to_avoid || []
  const dressesFor = value.dresses_for || []

  function toggleAesthetic(a) {
    if (aesthetics.includes(a)) set({ style_aesthetics: aesthetics.filter((x) => x !== a) })
    else if (aesthetics.length < 3) set({ style_aesthetics: [...aesthetics, a] })
  }

  function addColour() {
    const c = colorInput.trim().toLowerCase()
    if (c && !colours.includes(c)) set({ colors_to_avoid: [...colours, c] })
    setColorInput('')
  }

  return (
    <>
      <section className={styles.section}>
        <p className={styles.sectionLabel} id="pref-gender">Gender</p>
        <p className={styles.sectionHint}>Your avatar and every look are drawn to match, alongside your photos.</p>
        <ChoicePills
          options={GENDERS}
          value={value.gender || ''}
          onChange={(gender) => set({ gender })}
          labelledBy="pref-gender"
          customPlaceholder="Or describe it in your own words"
          customLabel="Describe your gender in your own words"
        />
      </section>

      {afterGender}

      <section className={styles.section}>
        <p className={styles.sectionLabel}>Your aesthetic <span className={styles.sectionHint}>(pick up to 3)</span></p>
        <div className={styles.pillGroup}>
          {AESTHETICS.map((a) => {
            const on = aesthetics.includes(a)
            const full = !on && aesthetics.length >= 3
            return (
              <button
                key={a}
                type="button"
                aria-pressed={on}
                className={`${styles.pill} ${on ? styles.pillActive : ''} ${full ? styles.pillDisabled : ''}`}
                onClick={() => toggleAesthetic(a)}
                disabled={full}
              >
                {a}
              </button>
            )
          })}
        </div>
      </section>

      <section className={styles.section}>
        <p className={styles.sectionLabel}>Fit</p>
        <div className={styles.pillGroup}>
          {FITS.map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={value.fit_preference === f}
              className={`${styles.pill} ${value.fit_preference === f ? styles.pillActive : ''}`}
              onClick={() => set({ fit_preference: value.fit_preference === f ? '' : f })}
            >
              {f}
            </button>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <label className={styles.sectionLabel} htmlFor="color-avoid-input">Colours I never wear</label>
        <div className={styles.tagInputWrap}>
          {colours.map((c) => (
            <span key={c} className={styles.tag}>
              {c}
              <button
                type="button"
                className={styles.tagRemove}
                onClick={() => set({ colors_to_avoid: colours.filter((x) => x !== c) })}
                aria-label={`Remove ${c}`}
              >
                ×
              </button>
            </span>
          ))}
          <input
            id="color-avoid-input"
            className={styles.tagInput}
            value={colorInput}
            maxLength={30}
            onChange={(e) => setColorInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ',') {
                e.preventDefault()
                addColour()
              }
            }}
            // Phones have no obvious Enter, so a colour typed and left is kept too
            onBlur={addColour}
            placeholder={colours.length === 0 ? 'Type a colour, e.g. orange' : ''}
          />
        </div>
      </section>

      <section className={styles.section}>
        <p className={styles.sectionLabel}>I dress for</p>
        <div className={styles.pillGroup}>
          {DRESSES_FOR.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={dressesFor.includes(d)}
              className={`${styles.pill} ${dressesFor.includes(d) ? styles.pillActive : ''}`}
              onClick={() => set({
                dresses_for: dressesFor.includes(d) ? dressesFor.filter((x) => x !== d) : [...dressesFor, d],
              })}
            >
              {d}
            </button>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <p className={styles.sectionLabel}>Climate</p>
        <div className={styles.climateToggle}>
          {CLIMATES.map(({ value: v, label }) => (
            <button
              key={v}
              type="button"
              aria-pressed={value.climate_preference === v}
              className={`${styles.climateBtn} ${value.climate_preference === v ? styles.climateBtnActive : ''}`}
              onClick={() => set({ climate_preference: value.climate_preference === v ? '' : v })}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <label className={styles.sectionLabel} htmlFor="stylist-notes">Tell your stylist</label>
        <textarea
          id="stylist-notes"
          className={styles.textarea}
          value={value.stylist_notes || ''}
          maxLength={600}
          onChange={(e) => set({ stylist_notes: e.target.value })}
          placeholder="Things PACK should always know about how you dress, e.g. I wear a hijab, no shorts."
        />
      </section>
    </>
  )
}

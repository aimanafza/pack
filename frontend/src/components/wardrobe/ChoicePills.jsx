import { useState } from 'react'
import styles from './ChoicePills.module.css'
import tagStyles from './CustomTags.module.css'

// Pick one option from a short list, shown as the same pills as formality and
// occasions instead of a browser dropdown. Tapping the chosen pill again clears it.
// With `customPlaceholder`, people can also type their own (like "cashmere"), which
// then shows as the chosen pill.
export default function ChoicePills({
  options,
  value,
  onChange,
  labelledBy,
  allowClear = true,
  customPlaceholder,
  customLabel,
}) {
  const [draft, setDraft] = useState('')
  const own = value && !options.includes(value) ? value : ''

  function addOwn() {
    const name = draft.trim().toLowerCase()
    if (!name) return
    onChange(name)
    setDraft('')
  }

  return (
    <>
      <div className={styles.group} role="radiogroup" aria-labelledby={labelledBy}>
        {options.map((option) => {
          const on = value === option
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={on}
              className={`${styles.pill} ${on ? styles.pillOn : ''}`}
              onClick={() => onChange(on && allowClear ? '' : option)}
            >
              {option.charAt(0).toUpperCase() + option.slice(1)}
            </button>
          )
        })}
        {own && (
          <button
            type="button"
            role="radio"
            aria-checked
            className={`${styles.pill} ${styles.pillOn}`}
            onClick={() => onChange('')}
            aria-label={`${own}, your own. Tap to clear`}
          >
            {own.charAt(0).toUpperCase() + own.slice(1)} ×
          </button>
        )}
      </div>

      {customPlaceholder && (
        <div className={tagStyles.wrap}>
          <div className={tagStyles.row}>
            <input
              className={tagStyles.input}
              placeholder={customPlaceholder}
              value={draft}
              maxLength={40}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  addOwn()
                }
              }}
              aria-label={customLabel || customPlaceholder}
            />
            <button type="button" className={tagStyles.add} onClick={addOwn} disabled={!draft.trim()}>
              Add
            </button>
          </div>
        </div>
      )}
    </>
  )
}

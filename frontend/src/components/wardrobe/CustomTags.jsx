import { useState } from 'react'
import styles from './CustomTags.module.css'

// The wearer's own values next to the preset pills, like an occasion ("mehndi") or a
// formality ("festive"). Always on show with an Add button, because pressing Enter isn't
// obvious on a phone keyboard. Own occasions are stored as "other:<name>" (prefix
// "other:"); own formalities are stored as typed. Anything not in `presets` is theirs.
export default function CustomTags({ values, onChange, presets = [], prefix = '', placeholder, label }) {
  const [draft, setDraft] = useState('')
  const list = values || []
  const own = list.filter((v) => !presets.includes(v))
  const show = (v) => (prefix && v.startsWith(prefix) ? v.slice(prefix.length) : v)

  function add() {
    const name = draft.trim().toLowerCase()
    if (!name) return
    const value = presets.includes(name) ? name : `${prefix}${name}`
    if (!list.includes(value)) onChange([...list, value])
    setDraft('')
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.row}>
        <input
          className={styles.input}
          placeholder={placeholder}
          value={draft}
          maxLength={40}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
          aria-label={label}
        />
        <button type="button" className={styles.add} onClick={add} disabled={!draft.trim()}>
          Add
        </button>
      </div>
      {own.length > 0 && (
        <div className={styles.tags}>
          {own.map((v) => (
            <span key={v} className={styles.tag}>
              {show(v)}
              <button
                type="button"
                className={styles.remove}
                onClick={() => onChange(list.filter((x) => x !== v))}
                aria-label={`Remove ${show(v)}`}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

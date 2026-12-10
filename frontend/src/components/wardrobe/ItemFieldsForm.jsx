import { useState } from 'react'
import { CATEGORIES, FABRICS, FORMALITIES, OCCASIONS, SEASONS, capitalise, subcategoryHint } from '../../utils/itemFields.js'
import { toUnit } from '../../utils/weight.js'
import CustomTags from './CustomTags.jsx'
import ChoicePills from './ChoicePills.jsx'
import styles from './UploadModal.module.css'

// The wardrobe item fields as a controlled form: `value` holds the fields (weight as
// `weightInput`, a string in the user's unit) and every edit calls `onChange` with the
// whole updated object. Styled with the add-item form's classes so both look the same.
export default function ItemFieldsForm({ value, onChange, unit }) {
  const [colorInput, setColorInput] = useState('')

  const set = (patch) => onChange({ ...value, ...patch })
  const toggle = (key, option) => {
    const list = value[key] || []
    set({ [key]: list.includes(option) ? list.filter((x) => x !== option) : [...list, option] })
  }

  function addColor(e) {
    if (e.key !== 'Enter' || !colorInput.trim()) return
    e.preventDefault()
    const c = colorInput.trim().toLowerCase()
    if (!value.color.includes(c)) set({ color: [...value.color, c] })
    setColorInput('')
  }

  return (
    <div className={styles.fields}>
      <div className={styles.field}>
        <label className={styles.label} htmlFor="bulk-name">Name</label>
        <input
          id="bulk-name"
          className={styles.input}
          type="text"
          value={value.name}
          onChange={(e) => set({ name: e.target.value })}
          placeholder="White linen shirt"
        />
      </div>

      <div className={styles.field}>
        <p className={styles.label} id="bulk-category-label">Category</p>
        <ChoicePills
          options={CATEGORIES}
          value={value.category}
          onChange={(category) => set({ category })}
          labelledBy="bulk-category-label"
        />
      </div>

      <div className={styles.row}>
        <div className={styles.field}>
          <label className={styles.label} htmlFor="bulk-subcategory">Subcategory</label>
          <input
            id="bulk-subcategory"
            className={styles.input}
            type="text"
            value={value.subcategory}
            onChange={(e) => set({ subcategory: e.target.value })}
            placeholder={subcategoryHint(value.category)}
          />
        </div>
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="bulk-color">Color(s)</label>
        <div className={styles.tagInputWrap} onClick={() => document.getElementById('bulk-color')?.focus()}>
          {value.color.map((c) => (
            <span key={c} className={styles.tag}>
              {c}
              <button
                type="button"
                className={styles.tagRemove}
                onClick={() => set({ color: value.color.filter((x) => x !== c) })}
                aria-label={`Remove ${c}`}
              >
                ×
              </button>
            </span>
          ))}
          <input
            id="bulk-color"
            className={styles.tagInput}
            value={colorInput}
            onChange={(e) => setColorInput(e.target.value)}
            onKeyDown={addColor}
            placeholder={value.color.length === 0 ? 'Type a color, press Enter' : ''}
          />
        </div>
      </div>

      <div className={styles.field}>
        <p className={styles.label} id="bulk-fabric-label">Fabric</p>
        <ChoicePills
          options={FABRICS}
          value={value.fabric}
          onChange={(fabric) => set({ fabric })}
          labelledBy="bulk-fabric-label" customPlaceholder="Add your own, e.g. cashmere" customLabel="Add your own fabric"
        />
      </div>

      <div className={styles.field}>
        <p className={styles.label}>Formality</p>
        <div className={styles.pillGroup}>
          {FORMALITIES.map((f) => (
            <button
              key={f}
              type="button"
              className={`${styles.pill} ${value.formality.includes(f) ? styles.pillActive : ''}`}
              onClick={() => toggle('formality', f)}
              aria-pressed={value.formality.includes(f)}
            >
              {f}
            </button>
          ))}
        </div>
        <CustomTags values={value.formality} onChange={(formality) => set({ formality })} presets={FORMALITIES} placeholder="Add your own, e.g. festive" label="Add your own formality" />
      </div>

      <div className={styles.field}>
        <p className={styles.label}>Occasions</p>
        <div className={styles.pillGroup}>
          {OCCASIONS.map((occ) => (
            <button
              key={occ}
              type="button"
              className={`${styles.pill} ${value.occasions.includes(occ) ? styles.pillActive : ''}`}
              onClick={() => toggle('occasions', occ)}
              aria-pressed={value.occasions.includes(occ)}
            >
              {occ}
            </button>
          ))}
        </div>
        <CustomTags values={value.occasions} onChange={(occasions) => set({ occasions })} presets={OCCASIONS} prefix="other:" placeholder="Add your own, e.g. mehndi" label="Add your own occasion" />
      </div>

      <div className={styles.field}>
        <p className={styles.label}>Season</p>
        <div className={styles.pillGroup}>
          {SEASONS.map((s) => (
            <button
              key={s}
              type="button"
              className={`${styles.pill} ${value.season.includes(s) ? styles.pillActive : ''}`}
              onClick={() => toggle('season', s)}
              aria-pressed={value.season.includes(s)}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="bulk-notes">Notes</label>
        <textarea
          id="bulk-notes"
          className={styles.textarea}
          value={value.notes}
          onChange={(e) => set({ notes: e.target.value })}
          placeholder="How you style it, what it pairs with..."
        />
      </div>

      <div className={styles.field}>
        <label className={styles.label} htmlFor="bulk-weight">Weight ({unit})</label>
        <input
          id="bulk-weight"
          className={styles.input}
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          value={value.weightInput}
          onChange={(e) => set({ weightInput: e.target.value })}
          placeholder={String(toUnit(300, unit))}
        />
      </div>
    </div>
  )
}

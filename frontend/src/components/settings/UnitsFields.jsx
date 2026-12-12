import { useState } from 'react'
import api from '../../utils/api.js'
import useStore from '../../store/index.js'
import { useHeightUnit } from '../../utils/height.js'
import styles from './Settings.module.css'

const WEIGHT = [
  { value: 'kg', label: 'Kilograms' },
  { value: 'lb', label: 'Pounds' },
]
const HEIGHT = [
  { value: 'cm', label: 'Centimetres' },
  { value: 'in', label: 'Feet and inches' },
]

// One pill switch: the choice shows at once and goes back if the save fails
function UnitSwitch({ label, options, value, onChange }) {
  return (
    <div className={styles.unitRow}>
      <p className={styles.unitName} id={`unit-${label}`}>{label}</p>
      <div className={styles.unitToggle} role="radiogroup" aria-labelledby={`unit-${label}`}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={value === option.value}
            className={`${styles.unitBtn} ${value === option.value ? styles.unitBtnActive : ''}`}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

// Weight and height units, saved the moment they change. Used in onboarding and Settings.
export default function UnitsFields({ onChanged }) {
  const weightUnit = useStore((s) => s.weightUnit)
  const setWeightUnit = useStore((s) => s.setWeightUnit)
  const updateUser = useStore((s) => s.updateUser)
  const heightUnit = useHeightUnit()
  const [error, setError] = useState('')

  async function save(field, next, previous, apply) {
    if (next === previous) return
    setError('')
    apply(next)
    onChanged?.()
    try {
      await api.patch('/api/v1/auth/me/units', { [field]: next })
    } catch {
      apply(previous)
      setError("That didn't save. Check your connection and try again.")
    }
  }

  return (
    <div className={styles.units}>
      <UnitSwitch
        label="Weight"
        options={WEIGHT}
        value={weightUnit}
        onChange={(next) => save('weight_unit', next, weightUnit, setWeightUnit)}
      />
      <UnitSwitch
        label="Height"
        options={HEIGHT}
        value={heightUnit}
        onChange={(next) => save('height_unit', next, heightUnit, (unit) => updateUser({ height_unit: unit }))}
      />
      {error && <p className={styles.error} role="alert">{error}</p>}
    </div>
  )
}

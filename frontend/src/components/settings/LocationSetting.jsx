import { useEffect, useState } from 'react'
import api from '../../utils/api.js'
import useStore from '../../store/index.js'
import { permissionState, shareLocationNow } from '../../utils/location.js'
import styles from './Settings.module.css'

const BLOCKED = "Your browser is blocking location for PACK. Allow it in your browser's site settings for PACK, then turn it on here again."

// On: PACK checks the weather where the member is. Off: it styles for typical weather
// and keeps no location for them. Saved to the account, so it holds on every device.
export default function LocationSetting() {
  const user = useStore((s) => s.user)
  const updateUser = useStore((s) => s.updateUser)
  const on = user?.location_on !== false
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)

  // On, but the browser says no: say so, since the switch alone can't fix that
  useEffect(() => {
    if (!on) return
    permissionState().then((state) => { if (state === 'denied') setNote(BLOCKED) })
  }, [on])

  async function choose(next) {
    if (next === on || saving) return
    setSaving(true)
    setNote('')
    updateUser({ location_on: next })
    try {
      await api.patch('/api/v1/auth/me/location', { on: next })
    } catch {
      updateUser({ location_on: on })
      setNote("That didn't save. Check your connection and try again.")
      setSaving(false)
      return
    }
    setSaving(false)
    if (!next) {
      setNote('Location off. PACK styles you for the usual weather this time of year.')
      return
    }
    // Turning it on is the member's own choice, so the browser can ask straight away
    const here = await shareLocationNow()
    if (here) setNote('Location on. PACK checks the weather where you are.')
    else setNote((await permissionState()) === 'denied' ? BLOCKED : "PACK couldn't find your location just now. It tries again next time.")
  }

  return (
    <div className={styles.units}>
      <div className={styles.unitRow}>
        <p className={styles.unitName} id="location-switch">Location</p>
        <div className={styles.unitToggle} role="radiogroup" aria-labelledby="location-switch">
          {[{ value: true, label: 'On' }, { value: false, label: 'Off' }].map((option) => (
            <button
              key={option.label}
              type="button"
              role="radio"
              aria-checked={on === option.value}
              className={`${styles.unitBtn} ${on === option.value ? styles.unitBtnActive : ''}`}
              onClick={() => choose(option.value)}
              disabled={saving}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>
      {note && <p className={styles.calendarNote} role="status">{note}</p>}
    </div>
  )
}

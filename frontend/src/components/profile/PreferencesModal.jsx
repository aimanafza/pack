import { useState, useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import api from '../../utils/api.js'
import useStore from '../../store/index.js'
import styles from './PreferencesModal.module.css'
import PreferencesFields, { preferencesFrom } from './PreferencesFields.jsx'

export default function PreferencesModal({ onClose }) {
  const user = useStore((s) => s.user)
  const updatePreferences = useStore((s) => s.updatePreferences)

  const [prefs, setPrefs] = useState(() => preferencesFrom(user?.preferences))

  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const autoCloseRef = useRef(null)

  // Close on Escape + cleanup auto-close timer on unmount
  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') handleClose() }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      clearTimeout(autoCloseRef.current)
    }
  }, [])

  async function handleSave() {
    setSaving(true)
    try {
      const payload = prefs
      const { data } = await api.patch('/api/v1/auth/me/preferences', payload)
      updatePreferences(data.data.preferences)
      setSaved(true)
      clearTimeout(autoCloseRef.current)
      autoCloseRef.current = setTimeout(() => onClose(), 5000)
    } finally {
      setSaving(false)
    }
  }

  function handleClose() {
    clearTimeout(autoCloseRef.current)
    onClose()
  }

  return createPortal(
    <>
      <div className={styles.backdrop} onClick={onClose} />
      <div className={styles.modal} role="dialog" aria-modal="true" aria-label="Preferences">
        <div className={styles.header}>
          <h2 className={styles.title}>Your Preferences</h2>
          <button className={styles.btnClose} onClick={onClose} type="button" aria-label="Close">×</button>
        </div>

        <div className={styles.body}>
          <PreferencesFields value={prefs} onChange={setPrefs} />
        </div>

        <div className={styles.footer}>
          {saved ? (
            <>
              <span className={styles.savedMsg}>Saved</span>
              <button className={styles.btnClose2} onClick={handleClose} type="button">
                Close
              </button>
            </>
          ) : (
            <button
              className={styles.btnSave}
              onClick={handleSave}
              disabled={saving}
              type="button"
            >
              {saving ? 'Saving...' : 'Save preferences'}
            </button>
          )}
        </div>
      </div>
    </>,
    document.body
  )
}

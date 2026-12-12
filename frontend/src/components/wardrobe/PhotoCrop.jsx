import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import styles from './PhotoCrop.module.css'

const MIN = 0.1          // the crop can't shrink below a tenth of the photo
const NUDGE = 0.01       // arrow keys move it by 1%
const FULL = [0, 0, 1, 1]

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))

// Crop a wardrobe photo to the piece. Opens on the box PACK found around it (or the whole
// photo); drag inside to move, drag a corner to resize. Hands back a JPEG of the crop.
export default function PhotoCrop({ src, initialBox, onDone, onCancel }) {
  const [box, setBox] = useState(() => (initialBox?.length === 4 ? initialBox : FULL))
  const [busy, setBusy] = useState(false)
  const imgRef = useRef(null)
  const drag = useRef(null)
  const doneRef = useRef(null)
  const cancelRef = useRef(onCancel)
  cancelRef.current = onCancel

  useEffect(() => {
    doneRef.current?.focus()
    const onKey = (e) => {
      if (e.key === 'Escape') cancelRef.current()
      const step = { ArrowLeft: [-NUDGE, 0], ArrowRight: [NUDGE, 0], ArrowUp: [0, -NUDGE], ArrowDown: [0, NUDGE] }[e.key]
      if (!step) return
      e.preventDefault()
      setBox(([l, t, r, b]) => {
        const dx = clamp(step[0], -l, 1 - r)
        const dy = clamp(step[1], -t, 1 - b)
        return [l + dx, t + dy, r + dx, b + dy]
      })
    }
    window.addEventListener('keydown', onKey)
    const scroll = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = scroll
    }
  }, [])

  function start(e, handle) {
    e.preventDefault()
    e.stopPropagation()
    const rect = imgRef.current.getBoundingClientRect()
    drag.current = { handle, x: e.clientX, y: e.clientY, w: rect.width, h: rect.height, from: box }
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }

  function move(e) {
    const d = drag.current
    if (!d) return
    const dx = (e.clientX - d.x) / d.w
    const dy = (e.clientY - d.y) / d.h
    let [l, t, r, b] = d.from
    if (d.handle === 'move') {
      const mx = clamp(dx, -l, 1 - r)
      const my = clamp(dy, -t, 1 - b)
      setBox([l + mx, t + my, r + mx, b + my])
      return
    }
    if (d.handle.includes('l')) l = clamp(l + dx, 0, r - MIN)
    if (d.handle.includes('r')) r = clamp(r + dx, l + MIN, 1)
    if (d.handle.includes('t')) t = clamp(t + dy, 0, b - MIN)
    if (d.handle.includes('b')) b = clamp(b + dy, t + MIN, 1)
    setBox([l, t, r, b])
  }

  function end() {
    drag.current = null
  }

  async function crop(useBox) {
    const img = imgRef.current
    if (!img?.naturalWidth) return
    setBusy(true)
    const [l, t, r, b] = useBox
    const sx = Math.round(l * img.naturalWidth)
    const sy = Math.round(t * img.naturalHeight)
    const sw = Math.max(1, Math.round((r - l) * img.naturalWidth))
    const sh = Math.max(1, Math.round((b - t) * img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = sw
    canvas.height = sh
    canvas.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh)
    canvas.toBlob((blob) => {
      setBusy(false)
      if (blob) onDone(new File([blob], 'cropped.jpg', { type: 'image/jpeg' }), useBox)
    }, 'image/jpeg', 0.92)
  }

  const [l, t, r, b] = box
  const frame = { left: `${l * 100}%`, top: `${t * 100}%`, width: `${(r - l) * 100}%`, height: `${(b - t) * 100}%` }

  return createPortal(
    <div className={styles.screen} role="dialog" aria-modal="true" aria-labelledby="crop-title">
      <div className={styles.bar}>
        <button type="button" className={styles.barBtn} onClick={onCancel}>Close</button>
        <h2 id="crop-title" className={styles.title}>Crop your photo</h2>
        <span className={styles.barSpacer} aria-hidden="true" />
      </div>

      <div className={styles.stage}>
        <div className={styles.imageWrap} onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
          <img ref={imgRef} src={src} crossOrigin="anonymous" alt="Your photo" className={styles.image} draggable={false} />
          <div
            className={styles.frame}
            style={frame}
            onPointerDown={(e) => start(e, 'move')}
            role="slider"
            tabIndex={-1}
            aria-label="Crop area. Drag to move, drag a corner to resize, or use the arrow keys."
            aria-valuetext={`${Math.round((r - l) * 100)}% wide, ${Math.round((b - t) * 100)}% tall`}
          >
            {['tl', 'tr', 'bl', 'br'].map((corner) => (
              <span
                key={corner}
                className={`${styles.corner} ${styles[corner]}`}
                onPointerDown={(e) => start(e, corner)}
                aria-hidden="true"
              />
            ))}
          </div>
        </div>
      </div>

      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={() => crop(FULL)} disabled={busy}>
          Use the whole photo
        </button>
        <button ref={doneRef} type="button" className={styles.primary} onClick={() => crop(box)} disabled={busy}>
          {busy ? 'Cropping...' : 'Crop'}
        </button>
      </div>
    </div>,
    document.body,
  )
}

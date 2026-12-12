import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import styles from './PhotoCropper.module.css'

const FRAME = 280          // the circle's size on screen
const OUTPUT = 800         // the saved square, sharp on any screen
const MAX_ZOOM = 4

// Position a photo inside a circle, like Instagram: drag to move, pinch, scroll or
// use the slider to zoom. Saves a square JPEG of what's inside the circle.
export default function PhotoCropper({ src, onSave, onCancel, onChooseAnother, saving, error }) {
  const [img, setImg] = useState(null)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const drag = useRef(null)
  const pinch = useRef(null)
  const saveRef = useRef(null)

  useEffect(() => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => { setImg(image); setZoom(1); setOffset({ x: 0, y: 0 }) }
    image.src = src
  }, [src])

  useEffect(() => {
    saveRef.current?.focus()
    const onKey = (e) => { if (e.key === 'Escape') onCancel() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onCancel])

  // At zoom 1 the photo just covers the circle
  const base = img ? FRAME / Math.min(img.naturalWidth, img.naturalHeight) : 1
  const scale = base * zoom
  const width = img ? img.naturalWidth * scale : 0
  const height = img ? img.naturalHeight * scale : 0

  // Never let an edge of the photo show inside the circle
  function clamp(next, w = width, h = height) {
    const maxX = Math.max(0, (w - FRAME) / 2)
    const maxY = Math.max(0, (h - FRAME) / 2)
    return { x: Math.min(maxX, Math.max(-maxX, next.x)), y: Math.min(maxY, Math.max(-maxY, next.y)) }
  }

  function zoomTo(value) {
    const z = Math.min(MAX_ZOOM, Math.max(1, value))
    setZoom(z)
    if (img) {
      const s = base * z
      setOffset((o) => clamp(o, img.naturalWidth * s, img.naturalHeight * s))
    }
  }

  function onPointerDown(e) {
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, start: offset }
  }

  function onPointerMove(e) {
    if (!drag.current || pinch.current) return
    const { x, y, start } = drag.current
    setOffset(clamp({ x: start.x + e.clientX - x, y: start.y + e.clientY - y }))
  }

  function onPointerUp() { drag.current = null }

  function onWheel(e) {
    e.preventDefault()
    zoomTo(zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))
  }

  function distance(touches) {
    return Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY)
  }

  function onTouchStart(e) {
    if (e.touches.length === 2) pinch.current = { d: distance(e.touches), zoom }
  }

  function onTouchMove(e) {
    if (e.touches.length === 2 && pinch.current) {
      zoomTo(pinch.current.zoom * (distance(e.touches) / pinch.current.d))
    }
  }

  function onTouchEnd(e) {
    if (e.touches.length < 2) pinch.current = null
  }

  // The wheel listener must not be passive, so the page doesn't scroll while zooming
  const frameRef = useRef(null)
  const wheelRef = useRef(onWheel)
  wheelRef.current = onWheel
  useEffect(() => {
    const el = frameRef.current
    if (!el) return undefined
    const handler = (e) => wheelRef.current(e)
    el.addEventListener('wheel', handler, { passive: false })
    return () => el.removeEventListener('wheel', handler)
  }, [img])

  function nudge(dx, dy) {
    setOffset((o) => clamp({ x: o.x + dx, y: o.y + dy }))
  }

  async function save() {
    if (!img) return
    const canvas = document.createElement('canvas')
    canvas.width = OUTPUT
    canvas.height = OUTPUT
    const ctx = canvas.getContext('2d')
    // The circle's top-left corner, in the photo's own pixels
    const sx = (width / 2 - offset.x - FRAME / 2) / scale
    const sy = (height / 2 - offset.y - FRAME / 2) / scale
    const size = FRAME / scale
    ctx.drawImage(img, sx, sy, size, size, 0, 0, OUTPUT, OUTPUT)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
    if (blob) onSave(new File([blob], 'profile.jpg', { type: 'image/jpeg' }))
  }

  return createPortal(
    <>
      <div className={styles.backdrop} onClick={onCancel} />
      <div className={styles.sheet} role="dialog" aria-modal="true" aria-labelledby="crop-title">
        <h2 className={styles.title} id="crop-title">Your profile picture</h2>
        <p className={styles.hint}>Drag to move. Pinch, scroll or use the slider to zoom.</p>

        <div
          ref={frameRef}
          className={styles.frame}
          style={{ width: FRAME, height: FRAME }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          tabIndex={0}
          aria-label="Photo position. Use the arrow keys to move it."
          onKeyDown={(e) => {
            const step = e.shiftKey ? 20 : 6
            if (e.key === 'ArrowLeft') { e.preventDefault(); nudge(-step, 0) }
            if (e.key === 'ArrowRight') { e.preventDefault(); nudge(step, 0) }
            if (e.key === 'ArrowUp') { e.preventDefault(); nudge(0, -step) }
            if (e.key === 'ArrowDown') { e.preventDefault(); nudge(0, step) }
          }}
        >
          {img ? (
            <img
              src={src}
              alt=""
              draggable={false}
              className={styles.photo}
              style={{
                width,
                height,
                transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
              }}
            />
          ) : (
            <span className={styles.loading}>Opening your photo...</span>
          )}
          <div className={styles.mask} aria-hidden="true" />
        </div>

        <label className={styles.zoomLabel} htmlFor="crop-zoom">Zoom</label>
        <input
          id="crop-zoom"
          className={styles.zoom}
          type="range"
          min="1"
          max={MAX_ZOOM}
          step="0.01"
          value={zoom}
          onChange={(e) => zoomTo(Number(e.target.value))}
        />

        {error && <p className={styles.error} role="alert">{error}</p>}

        <div className={styles.actions}>
          <button ref={saveRef} type="button" className={styles.primary} onClick={save} disabled={!img || saving}>
            {saving ? 'Saving...' : 'Save picture'}
          </button>
          <button type="button" className={styles.quiet} onClick={onChooseAnother} disabled={saving}>
            Choose another photo
          </button>
          <button type="button" className={styles.textBtn} onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        </div>
      </div>
    </>,
    document.body,
  )
}

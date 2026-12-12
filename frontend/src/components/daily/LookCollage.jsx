import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import styles from './LookCollage.module.css'

// One look laid out like a flat lay: outerwear tall on the left, the top and bottom
// stacked beside it (a dress takes both rows), and shoes, bags and accessories in a
// strip along the bottom. Photos are shown whole, never cropped.
//
// As a moodboard (`editable`), every piece can be dragged anywhere on the board, or
// nudged with the arrow keys. Positions are % of the board, so a board arranged on a
// laptop looks the same on a phone. A saved `board` that covers every piece is shown
// as arranged even when not editable.
const STRIP = new Set(['shoes', 'bag', 'accessory'])
const MAIN_ORDER = { top: 0, dress: 0, bottom: 1 }
const NUDGE = 2      // % per arrow key press
const MIN_SIZE = 8   // smallest a piece can get, % of the board width

// Wardrobe photos often carry empty space around the piece. Cloudinary trims that edge
// (never the piece), so the collage shows the clothes, and a board box is the piece itself.
function trimmed(url) {
  if (!url || !url.includes('res.cloudinary.com/') || !url.includes('/image/upload/') || url.includes('e_trim')) return url
  return url.replace('/image/upload/', '/image/upload/e_trim:10/')
}

function Photo({ item, onRatio }) {
  // Reports the photo's own proportions, so a board piece can be sized to the photo
  const report = (img) => {
    if (img?.naturalWidth && img.naturalHeight) onRatio?.(item.id, img.naturalWidth / img.naturalHeight)
  }
  return item.image_url
    ? (
      <img
        src={trimmed(item.image_url)}
        alt={item.name}
        className={styles.photo}
        loading="lazy"
        draggable="false"
        ref={(img) => img?.complete && report(img)}
        onLoad={(e) => report(e.currentTarget)}
      />
    )
    : <span className={styles.name}>{item.name}</span>
}

// Shrinks a spot to the photo's proportions, centred where it was, so the box (and
// what can be grabbed) is the photo itself rather than the empty space around it
function fitToPhoto(spot, ratio, stage) {
  if (!spot || !ratio || !stage.w || !stage.h) return spot
  const pw = (spot.w * stage.w) / 100
  const ph = (spot.h * stage.h) / 100
  if (!pw || !ph) return spot
  const w = pw / ph > ratio ? ph * ratio : pw
  const h = pw / ph > ratio ? ph : pw / ratio
  if (Math.abs(w - pw) < 0.5 && Math.abs(h - ph) < 0.5) return spot
  const nw = (w / stage.w) * 100
  const nh = (h / stage.h) * 100
  return { ...spot, x: spot.x + (spot.w - nw) / 2, y: spot.y + (spot.h - nh) / 2, w: nw, h: nh }
}

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v))
}

export default function LookCollage({
  items = [], size = 'lg', loading = false, loadingText = 'Styling your day...',
  compactOnPhone = false, board = null, editable = false, onBoardChange,
}) {
  const compact = compactOnPhone ? styles.compactPhone : ''
  const stageRef = useRef(null)
  const cellRefs = useRef({})
  const drag = useRef(null)                     // the gesture in progress: move, pinch or resize
  const pointers = useRef(new Map())             // fingers (or the mouse) on the board
  const [selected, setSelected] = useState(null) // the piece showing its resize handle
  const [defaults, setDefaults] = useState({})   // PACK's own layout, measured, in %
  const [spots, setSpots] = useState({})         // what is on screen right now
  const [ratios, setRatios] = useState({})       // each photo's width / height
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 })
  const noteRatio = (id, ratio) => setRatios((r) => (Math.abs((r[id] || 0) - ratio) < 0.001 ? r : { ...r, [id]: ratio }))
  const spotsRef = useRef({})
  useEffect(() => { spotsRef.current = spots }, [spots])

  const ids = items.map((i) => i.id).join(',')
  const savedCoversAll = !!board && items.length > 0 && items.every((i) => board[i.id])
  const boardMode = editable || savedCoversAll

  // Measure where PACK's layout puts each piece, so the board starts from it
  useLayoutEffect(() => {
    if (!boardMode || !stageRef.current) return
    const measure = () => {
      const stage = stageRef.current?.getBoundingClientRect()
      if (!stage?.width || !stage?.height) return
      setStageSize((prev) => (prev.w === stage.width && prev.h === stage.height ? prev : { w: stage.width, h: stage.height }))
      const next = {}
      for (const item of items) {
        const r = cellRefs.current[item.id]?.getBoundingClientRect()
        if (!r) continue
        next[item.id] = {
          x: ((r.left - stage.left) / stage.width) * 100,
          y: ((r.top - stage.top) / stage.height) * 100,
          w: (r.width / stage.width) * 100,
          h: (r.height / stage.height) * 100,
          z: 1,
        }
      }
      setDefaults(next)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(stageRef.current)
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardMode, ids])

  // What's shown: the member's placement where there is one, PACK's layout otherwise
  useEffect(() => {
    if (drag.current) return
    const next = {}
    for (const item of items) {
      const spot = fitToPhoto(board?.[item.id] || defaults[item.id], ratios[item.id], stageSize)
      if (spot) next[item.id] = spot
    }
    setSpots(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, board, defaults, ratios, stageSize])

  const topZ = useMemo(() => Math.max(1, ...Object.values(spots).map((s) => s.z || 1)), [spots])

  function commit(next) {
    onBoardChange?.(next)
  }

  // Grow or shrink a piece, keeping its proportions so the photo never stretches.
  // `anchor` "center" scales around the middle (pinch, keys, trackpad); "corner"
  // keeps the top-left still (dragging the handle).
  function scaled(spot, factor, anchor = 'center') {
    let w = clamp(spot.w * factor, MIN_SIZE, 100)
    let h = spot.h * (w / spot.w)
    if (h > 100) {
      w *= 100 / h
      h = 100
    }
    if (anchor === 'corner') {
      return { ...spot, w, h, x: clamp(spot.x, 0, 100 - w), y: clamp(spot.y, 0, 100 - h) }
    }
    const cx = spot.x + spot.w / 2
    const cy = spot.y + spot.h / 2
    return { ...spot, w, h, x: clamp(cx - w / 2, 0, 100 - w), y: clamp(cy - h / 2, 0, 100 - h) }
  }

  function distance() {
    const [a, b] = [...pointers.current.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }

  function startGesture(e, id, type) {
    if (!editable || e.button > 0) return
    e.preventDefault()
    e.stopPropagation()
    setSelected(id)
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const stage = stageRef.current.getBoundingClientRect()
    const current = drag.current?.last || spotsRef.current[id]

    // A second finger on the same piece turns a move into a pinch
    if (pointers.current.size === 2 && drag.current?.id === id) {
      drag.current = { type: 'pinch', id, spot: current, d0: distance() || 1, stage }
      return
    }
    const spot = { ...current, z: topZ + 1 }
    drag.current = { type, id, spot, startX: e.clientX, startY: e.clientY, stage }
    setSpots((s) => ({ ...s, [id]: spot }))
  }

  function onPointerMove(e) {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const d = drag.current
    if (!d) return
    if (d.type === 'pinch') {
      if (pointers.current.size < 2) return
      d.last = scaled(d.spot, distance() / d.d0)
    } else if (d.type === 'resize') {
      const dx = ((e.clientX - d.startX) / d.stage.width) * 100
      d.last = scaled(d.spot, (d.spot.w + dx) / d.spot.w, 'corner')
    } else {
      const dx = ((e.clientX - d.startX) / d.stage.width) * 100
      const dy = ((e.clientY - d.startY) / d.stage.height) * 100
      d.last = {
        ...d.spot,
        x: clamp(d.spot.x + dx, 0, 100 - d.spot.w),
        y: clamp(d.spot.y + dy, 0, 100 - d.spot.h),
      }
    }
    setSpots((s) => ({ ...s, [d.id]: d.last }))
  }

  function onPointerUp(e) {
    pointers.current.delete(e.pointerId)
    const d = drag.current
    if (!d) return
    // Lifting one finger of a pinch keeps the size; the other finger moves on from there
    if (d.type === 'pinch' && pointers.current.size === 1) {
      const [p] = [...pointers.current.values()]
      drag.current = { type: 'move', id: d.id, spot: d.last || d.spot, startX: p.x, startY: p.y, stage: d.stage }
      return
    }
    if (pointers.current.size > 0) return
    drag.current = null
    const next = { ...spotsRef.current, [d.id]: d.last || d.spot }
    setSpots(next)
    commit(next)
  }

  // Trackpad pinch arrives as a wheel event with ctrlKey; plain scrolling passes through
  useEffect(() => {
    const stage = stageRef.current
    if (!editable || !stage) return
    let timer
    const onWheel = (e) => {
      if (!e.ctrlKey) return
      const id = e.target.closest('[data-piece]')?.dataset.piece
      if (!id || !spotsRef.current[id]) return
      e.preventDefault()
      const next = { ...spotsRef.current, [id]: scaled(spotsRef.current[id], Math.exp(-e.deltaY * 0.01)) }
      spotsRef.current = next
      setSpots(next)
      setSelected(id)
      clearTimeout(timer)
      timer = setTimeout(() => commit(spotsRef.current), 300)
    }
    stage.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      stage.removeEventListener('wheel', onWheel)
      clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editable, boardMode])

  function onKeyDown(e, id) {
    const step = { ArrowLeft: [-NUDGE, 0], ArrowRight: [NUDGE, 0], ArrowUp: [0, -NUDGE], ArrowDown: [0, NUDGE] }[e.key]
    const grow = { '+': 1.08, '=': 1.08, '-': 1 / 1.08, _: 1 / 1.08 }[e.key]
    if (!editable || (!step && !grow)) return
    e.preventDefault()
    const spot = spotsRef.current[id]
    const moved = grow
      ? scaled(spot, grow)
      : { ...spot, x: clamp(spot.x + step[0], 0, 100 - spot.w), y: clamp(spot.y + step[1], 0, 100 - spot.h) }
    const next = { ...spotsRef.current, [id]: { ...moved, z: topZ + 1 } }
    setSpots(next)
    commit(next)
  }

  if (loading) {
    return (
      <div className={`${styles.root} ${styles[size]} ${compact} ${styles.loadingRoot}`} aria-busy="true">
        <p className={styles.loadingText}>{loadingText}</p>
      </div>
    )
  }

  const outer = items.filter((i) => i.category === 'outerwear')
  const strip = items.filter((i) => STRIP.has(i.category))
  const main = items
    .filter((i) => i.category !== 'outerwear' && !STRIP.has(i.category))
    .sort((a, b) => (MAIN_ORDER[a.category] ?? 2) - (MAIN_ORDER[b.category] ?? 2))

  // Extra coats join the clothes column so nothing in the look goes missing
  const leftColumn = outer.slice(0, 1)
  const rightColumn = [...outer.slice(1), ...main]
  const columns = [leftColumn, rightColumn].filter((c) => c.length)
  const cellRef = (id) => (el) => { cellRefs.current[id] = el }

  return (
    <div className={`${styles.root} ${styles[size]} ${compact} ${editable ? styles.editable : ''}`}>
      <div className={styles.stage} ref={stageRef}>
        {/* PACK's layout. On a board it stays in place, hidden, as the starting point */}
        <div className={`${styles.auto} ${boardMode ? styles.measureOnly : ''}`} aria-hidden={boardMode || undefined}>
          <div className={styles.columns} style={{ gridTemplateColumns: `repeat(${columns.length || 1}, minmax(0, 1fr))` }}>
            {columns.map((col, i) => (
              <div key={i} className={styles.column}>
                {col.map((item) => (
                  <div key={item.id} ref={cellRef(item.id)} className={`${styles.piece} ${styles.columnPiece}`}>
                    {!boardMode && <Photo item={item} />}
                  </div>
                ))}
              </div>
            ))}
          </div>
          {strip.length > 0 && (
            <div className={styles.strip}>
              {strip.map((item) => (
                <div key={item.id} ref={cellRef(item.id)} className={`${styles.piece} ${styles.stripPiece}`}>
                  {!boardMode && <Photo item={item} />}
                </div>
              ))}
            </div>
          )}
        </div>

        {boardMode && (
          <div
            className={styles.board}
            {...(editable ? {
              // A second finger anywhere on the board pinches the piece being held;
              // a tap on empty board puts the handle away
              onPointerDown: (e) => {
                if (drag.current?.type === 'move') startGesture(e, drag.current.id, 'move')
                else setSelected(null)
              },
              onPointerMove,
              onPointerUp,
              onPointerCancel: onPointerUp,
            } : {})}
          >
            {items.filter((item) => spots[item.id]).map((item) => {
              const s = spots[item.id]
              return (
                <div
                  key={item.id}
                  data-piece={item.id}
                  className={`${styles.boardPiece} ${drag.current?.id === item.id ? styles.dragging : ''} ${editable && selected === item.id ? styles.selected : ''}`}
                  style={{ left: `${s.x}%`, top: `${s.y}%`, width: `${s.w}%`, height: `${s.h}%`, zIndex: s.z || 1 }}
                  {...(editable ? {
                    role: 'button',
                    tabIndex: 0,
                    'aria-label': `${item.name}. Drag to move, pinch or drag the corner to resize. Arrow keys move, plus and minus resize.`,
                    onPointerDown: (e) => startGesture(e, item.id, 'move'),
                    onFocus: () => setSelected(item.id),
                    onPointerMove,
                    onPointerUp,
                    onPointerCancel: onPointerUp,
                    onKeyDown: (e) => onKeyDown(e, item.id),
                  } : {})}
                >
                  <Photo item={item} onRatio={noteRatio} />
                  {editable && selected === item.id && (
                    <span
                      className={styles.handle}
                      aria-hidden="true"
                      onPointerDown={(e) => startGesture(e, item.id, 'resize')}
                      onPointerMove={onPointerMove}
                      onPointerUp={onPointerUp}
                      onPointerCancel={onPointerUp}
                    />
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

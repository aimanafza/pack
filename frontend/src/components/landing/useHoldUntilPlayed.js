import { useEffect, useState } from 'react'

// Phones only: while a demo is on screen and hasn't played through once, the page
// won't scroll further down past it. Scrolling back up always works, and people who
// ask for reduced motion are never held. Returns whether it's holding right now, so
// the demo can show that it's playing.
export default function useHoldUntilPlayed(ref, played) {
  const [holding, setHolding] = useState(false)

  useEffect(() => {
    if (played) {
      setHolding(false)
      return undefined
    }
    const phone = window.matchMedia?.('(max-width: 767px)').matches
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const el = ref.current
    if (!phone || calm || !el || typeof IntersectionObserver === 'undefined') return undefined

    let on = false
    let touchY = null

    const io = new IntersectionObserver(([entry]) => {
      const next = entry.intersectionRatio >= 0.85
      if (next && !on) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
      on = next
      setHolding(next)
    }, { threshold: [0, 0.5, 0.85, 1] })
    io.observe(el)

    // Only downward movement is stopped
    const onWheel = (e) => { if (on && e.deltaY > 0) e.preventDefault() }
    const onTouchStart = (e) => { touchY = e.touches[0]?.clientY ?? null }
    const onTouchMove = (e) => {
      if (!on || touchY == null) return
      const y = e.touches[0]?.clientY ?? touchY
      if (y < touchY) e.preventDefault()
    }
    const onKey = (e) => {
      if (on && [' ', 'PageDown', 'ArrowDown', 'End'].includes(e.key)) e.preventDefault()
    }

    window.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('touchstart', onTouchStart, { passive: true })
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('keydown', onKey)
    return () => {
      io.disconnect()
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('touchstart', onTouchStart)
      window.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('keydown', onKey)
      setHolding(false)
    }
  }, [ref, played])

  return holding
}

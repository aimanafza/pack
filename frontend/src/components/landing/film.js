// Small helpers the landing page's self-playing demos share

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// Scroll an element over a set time, so the reader can follow it. `alive` says
// whether the film is still playing; it stops early if not.
export function glide(el, to, ms, alive = () => true) {
  return new Promise((resolve) => {
    if (!el) return resolve()
    const from = el.scrollTop
    const target = Math.max(0, Math.min(to, el.scrollHeight - el.clientHeight))
    const start = performance.now()
    let done = false
    const finish = () => {
      if (done) return
      done = true
      if (alive()) el.scrollTop = target
      resolve()
    }
    const step = () => {
      if (done) return
      if (!alive()) return finish()
      const t = Math.min(1, (performance.now() - start) / ms)
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2
      el.scrollTop = from + (target - from) * eased
      if (t < 1) requestAnimationFrame(step)
      else finish()
    }
    requestAnimationFrame(step)
    // Background tabs pause animation frames; never let a film hang
    setTimeout(finish, ms + 150)
  })
}

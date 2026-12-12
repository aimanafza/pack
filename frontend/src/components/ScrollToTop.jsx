import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

export default function ScrollToTop() {
  const { pathname, state, hash } = useLocation()
  useEffect(() => {
    // Skip scroll-to-top when navigating to a trip's lookbook section directly, or to
    // a section by its #id (the page lands there itself)
    if (state?.initialLook != null || hash) return
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

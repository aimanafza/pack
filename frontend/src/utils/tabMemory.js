import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

// Like a phone app's tabs: tapping Profile returns to wherever you were inside it
// (the avatar builder, Style DNA) instead of always starting at the top.
const KEY = 'pack_tab_profile'

export function profileTabPath() {
  try { return localStorage.getItem(KEY) || '/profile' } catch { return '/profile' }
}

export function forgetProfileTab() {
  try { localStorage.removeItem(KEY) } catch { /* nothing to forget */ }
}

// Called by the tab bar and sidebar, which are on every signed-in page
export function useRememberProfileTab() {
  const location = useLocation()
  useEffect(() => {
    if (!location.pathname.startsWith('/profile')) return
    try { localStorage.setItem(KEY, location.pathname + location.search) } catch { /* not remembered */ }
  }, [location.pathname, location.search])
}

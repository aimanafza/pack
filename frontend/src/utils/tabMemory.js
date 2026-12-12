import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

// Like a phone app's tabs: tapping Profile returns to wherever you were inside it
// (Style DNA, say) instead of always starting at the top. The avatar builder is the
// exception: it opens only when someone taps their avatar, never from the tab.
const KEY = 'pack_tab_profile'
const AVATAR_BUILDER = '/profile/build-avatar'

export function profileTabPath() {
  try {
    const saved = localStorage.getItem(KEY) || '/profile'
    // Older builds remembered the avatar builder; that never reopens from the tab
    return saved.startsWith(AVATAR_BUILDER) ? '/profile' : saved
  } catch { return '/profile' }
}

export function forgetProfileTab() {
  try { localStorage.removeItem(KEY) } catch { /* nothing to forget */ }
}

// Called by the tab bar and sidebar, which are on every signed-in page
export function useRememberProfileTab() {
  const location = useLocation()
  useEffect(() => {
    if (!location.pathname.startsWith('/profile')) return
    try {
      // Being in the avatar builder keeps the Profile page itself as the tab's place
      const path = location.pathname.startsWith(AVATAR_BUILDER) ? '/profile' : location.pathname + location.search
      localStorage.setItem(KEY, path)
    } catch { /* not remembered */ }
  }, [location.pathname, location.search])
}

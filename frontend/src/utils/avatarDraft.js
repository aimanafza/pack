// The avatar builder saves its progress as people go, so leaving the page, pressing
// the browser's back button or refreshing never loses anything. One draft per account
// (keyed by user id), cleared when the avatar is saved and when the person signs out.
const PREFIX = 'pack_avatar_draft:'

export function readAvatarDraft(userId) {
  if (!userId) return null
  try {
    const raw = localStorage.getItem(PREFIX + userId)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function writeAvatarDraft(userId, draft) {
  if (!userId) return
  try { localStorage.setItem(PREFIX + userId, JSON.stringify(draft)) } catch { /* storage full or blocked */ }
}

export function clearAvatarDraft(userId) {
  try {
    if (userId) localStorage.removeItem(PREFIX + userId)
  } catch { /* nothing to clear */ }
}

// Every draft on this device: used on sign-out, so the next person never sees one
export function clearAllAvatarDrafts() {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).forEach((k) => localStorage.removeItem(k))
  } catch { /* nothing to clear */ }
}

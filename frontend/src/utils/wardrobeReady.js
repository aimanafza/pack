// The least a wardrobe needs before PACK styles a day. Below this the stylist has too
// little to choose from to be useful, so Plan doesn't ask (or pay) for a look at all.
// The server checks the same numbers (backend/app/api/routes/daily.py, STYLING_MINIMUM).
export const STYLING_MINIMUM = { top: 4, bottom: 2, shoes: 1 }

// How many more of each are still needed, e.g. { top: 2, shoes: 1 }; empty when ready.
// A dress covers both a top and a bottom.
export function wardrobeShortfall(items) {
  const counts = { top: 0, bottom: 0, shoes: 0 }
  for (const item of items || []) {
    const category = String(item.category || '').toLowerCase()
    if (category === 'dress') {
      counts.top += 1
      counts.bottom += 1
    } else if (category in counts) {
      counts[category] += 1
    }
  }
  const short = {}
  for (const [category, needed] of Object.entries(STYLING_MINIMUM)) {
    if (counts[category] < needed) short[category] = needed - counts[category]
  }
  return short
}

const WORDS = {
  top: (n) => `${n} more ${n === 1 ? 'top' : 'tops'}`,
  bottom: (n) => `${n} more ${n === 1 ? 'bottom' : 'bottoms'}`,
  shoes: (n) => `${n} more ${n === 1 ? 'pair' : 'pairs'} of shoes`,
}

// "2 more tops and 1 more pair of shoes"
export function shortfallText(short) {
  const parts = Object.entries(short).map(([category, n]) => WORDS[category](n))
  if (parts.length <= 1) return parts.join('')
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

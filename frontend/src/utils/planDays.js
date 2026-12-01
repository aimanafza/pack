// Shared helpers for Plan: dates as the member's local YYYY-MM-DD (never through UTC),
// and turning a stylist outfit into pieces the collage can lay out.

export function isoDay(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function parseDay(iso) {
  return new Date(`${iso}T00:00:00`)
}

export function addDays(iso, n) {
  const d = parseDay(iso)
  d.setDate(d.getDate() + n)
  return isoDay(d)
}

export function daysBetween(a, b) {
  return Math.round((parseDay(b) - parseDay(a)) / 86400000)
}

export function tripOn(trips, iso) {
  return trips.find((t) => t.start_date <= iso && iso <= t.end_date)
}

export function packedShare(trip) {
  const items = trip.packing_list?.raw_items || []
  if (!items.length) return null
  return Math.round((items.filter((i) => i.checked).length / items.length) * 100)
}

// The stylist sometimes returns an id that isn't in the wardrobe (a known gap, see the
// daily id check on the roadmap). Its name still says what it is, so the collage can
// place it in the right spot.
const NAME_HINTS = [
  ['outerwear', /\b(coat|jacket|blazer|trench|parka|puffer|cardigan)\b/i],
  ['dress', /\b(dress|jumpsuit|gown)\b/i],
  ['bottom', /\b(skirt|jeans|trousers|pants|shorts|denim)\b/i],
  ['shoes', /\b(shoes?|boots?|flats|heels|loafers|sneakers|sandals|sambas|mules|pumps)\b/i],
  ['bag', /\b(bag|tote|clutch|purse|backpack)\b/i],
  ['accessory', /\b(watch|belt|scarf|sunglasses|sunnies|necklace|earrings|hat|bracelet)\b/i],
  ['top', /\b(top|cami|shirt|tee|blouse|sweater|knit|halter|tank|corset|bodysuit|jumper)\b/i],
]

export function guessCategory(name = '') {
  return NAME_HINTS.find(([, re]) => re.test(name))?.[0] || 'other'
}

export function outfitItems(outfit, byId) {
  if (!outfit) return []
  return outfit.item_ids.map((id, i) => {
    const name = outfit.item_names?.[i] || byId[id]?.name || 'Piece'
    return {
      id,
      name,
      image_url: outfit.item_image_urls?.[i] || byId[id]?.image_url || '',
      category: byId[id]?.category || guessCategory(name),
      inWardrobe: !!byId[id],
    }
  })
}

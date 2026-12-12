import useStore from '../store/index.js'

// Heights are stored as the feet-and-inch range people pick (the avatar prompt reads
// it). Only the label changes with the unit.
const CM_LABELS = {
  "Under 5'2": 'Under 157 cm',
  "5'2–5'5": '157 to 165 cm',
  "5'5–5'8": '165 to 173 cm',
  "5'8–5'11": '173 to 180 cm',
  "6'+": '180 cm and over',
}

export function useHeightUnit() {
  return useStore((s) => (s.user?.height_unit === 'cm' ? 'cm' : 'in'))
}

export function heightLabel(value, unit) {
  return unit === 'cm' ? CM_LABELS[value] || value : value
}

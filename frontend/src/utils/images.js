import api from './api.js'

// Every image picker in PACK accepts iPhone photos (HEIC) as well as the usual formats
export const IMAGE_ACCEPT = 'image/*,.heic,.heif'

export function isHeic(file) {
  const type = (file?.type || '').toLowerCase()
  const name = (file?.name || '').toLowerCase()
  return type.includes('heic') || type.includes('heif') || name.endsWith('.heic') || name.endsWith('.heif')
}

// Some systems give HEIC files no type at all, so the name counts too
export function isImageFile(file) {
  return (file?.type || '').startsWith('image/') || isHeic(file)
}

function jpegName(name) {
  return (name || 'photo').replace(/\.(heic|heif)$/i, '') + '.jpg'
}

// Safari can draw HEIC itself; turning it into a JPEG here saves a trip to the server
async function convertInBrowser(file) {
  if (typeof createImageBitmap !== 'function') return null
  try {
    const bitmap = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d').drawImage(bitmap, 0, 0)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
    return blob ? new File([blob], jpegName(file.name), { type: 'image/jpeg' }) : null
  } catch {
    return null
  }
}

// A HEIC photo becomes a JPEG; anything else comes back as it was. Throws with a
// message the member can act on if the photo can't be opened.
export async function normalizeImage(file) {
  if (!isHeic(file)) return file
  const local = await convertInBrowser(file)
  if (local) return local
  const form = new FormData()
  form.append('image', file)
  try {
    const { data } = await api.post('/api/v1/uploads/convert-heic', form, { responseType: 'blob' })
    return new File([data], jpegName(file.name), { type: 'image/jpeg' })
  } catch {
    throw new Error("PACK couldn't open that iPhone photo. Try again, or export it as a JPEG.")
  }
}

// Several at once; photos that can't be opened are left out
export async function normalizeImages(fileList) {
  const files = [...(fileList || [])].filter(isImageFile)
  const results = await Promise.allSettled(files.map(normalizeImage))
  return results.filter((r) => r.status === 'fulfilled').map((r) => r.value)
}

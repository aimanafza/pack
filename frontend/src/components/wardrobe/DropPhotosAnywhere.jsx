import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import useBulkUpload from '../../store/bulkUpload.js'
import { isImageFile } from '../../utils/images.js'
import styles from './DropPhotosAnywhere.module.css'

// Photos dragged in from the desktop can be dropped anywhere on the page, not just on
// the upload box. They go to review, where PACK fills in each piece.
export default function DropPhotosAnywhere() {
  const [over, setOver] = useState(false)
  const depth = useRef(0)
  const startUploads = useBulkUpload((s) => s.startUploads)
  const navigate = useNavigate()
  const { pathname } = useLocation()

  useEffect(() => {
    const carriesFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files')
    // A window with its own drop box (Add to Wardrobe) handles its own drops
    const inDialog = (e) => !!e.target?.closest?.('[role="dialog"]')

    function enter(e) {
      if (!carriesFiles(e) || inDialog(e)) return
      depth.current += 1
      setOver(true)
    }
    function leave(e) {
      if (!carriesFiles(e)) return
      depth.current = Math.max(0, depth.current - 1)
      if (!depth.current) setOver(false)
    }
    function overPage(e) {
      if (!carriesFiles(e) || inDialog(e)) return
      e.preventDefault()   // without this the browser opens the photo instead
      e.dataTransfer.dropEffect = 'copy'
    }
    function drop(e) {
      if (!carriesFiles(e) || inDialog(e)) return
      e.preventDefault()
      depth.current = 0
      setOver(false)
      const photos = [...e.dataTransfer.files].filter(isImageFile)
      if (!photos.length) return
      startUploads(photos)
      if (pathname !== '/wardrobe/review') navigate('/wardrobe/review')
    }

    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', overPage)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', overPage)
      window.removeEventListener('drop', drop)
    }
  }, [startUploads, navigate, pathname])

  if (!over) return null
  return createPortal(
    <div className={styles.overlay} aria-live="polite">
      <div className={styles.frame}>
        <p className={styles.title}>Drop your photos</p>
        <p className={styles.sub}>PACK reads each one and fills in the details for you to check.</p>
      </div>
    </div>,
    document.body
  )
}

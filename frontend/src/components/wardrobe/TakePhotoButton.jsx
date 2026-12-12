import { useRef } from 'react'
import styles from './TakePhotoButton.module.css'
import { IMAGE_ACCEPT } from '../../utils/images.js'

// Opens the phone's camera straight away (the back camera, for photographing clothes)
// and hands the photo over like a chosen file. Hidden on laptops and desktops, which
// have no camera pointed at the wardrobe.
export default function TakePhotoButton({ onFiles, className = '', children = 'Take a photo' }) {
  const inputRef = useRef(null)
  return (
    <>
      {/* The wrapper hides it on laptops, so the button keeps the caller's own styles */}
      <span className={styles.onlyTouch}>
        <button type="button" className={className} onClick={() => inputRef.current?.click()}>
          {children}
        </button>
      </span>
      <input
        ref={inputRef}
        type="file"
        accept={IMAGE_ACCEPT}
        capture="environment"
        className={styles.input}
        onChange={(e) => { if (e.target.files?.length) onFiles(e.target.files); e.target.value = '' }}
      />
    </>
  )
}

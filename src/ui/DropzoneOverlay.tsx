import { useEffect, useState } from 'react'
import { useTheater } from '../store'

export function DropzoneOverlay() {
  const [isDragging, setIsDragging] = useState(false)
  const addLocalMedia = useTheater((s) => s.addLocalMedia)

  useEffect(() => {
    let dragCounter = 0

    const isVideoFile = (e: DragEvent): boolean => {
      if (!e.dataTransfer?.types) return false
      return e.dataTransfer.types.includes('Files')
    }

    const onDragEnter = (e: DragEvent) => {
      e.preventDefault()
      if (!isVideoFile(e)) return
      dragCounter++
      if (dragCounter === 1) {
        setIsDragging(true)
      }
    }

    const onDragOver = (e: DragEvent) => {
      e.preventDefault()
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy'
      }
    }

    const onDragLeave = (e: DragEvent) => {
      e.preventDefault()
      dragCounter--
      if (dragCounter <= 0) {
        dragCounter = 0
        setIsDragging(false)
      }
    }

    const onDrop = (e: DragEvent) => {
      e.preventDefault()
      dragCounter = 0
      setIsDragging(false)

      const files = e.dataTransfer?.files
      if (!files || files.length === 0) return

      for (let i = 0; i < files.length; i++) {
        const file = files[i]
        const name = file.name.toLowerCase()
        const isVideo =
          file.type.startsWith('video/') ||
          name.endsWith('.mp4') ||
          name.endsWith('.webm') ||
          name.endsWith('.mkv') ||
          name.endsWith('.mov') ||
          name.endsWith('.m4v')

        if (isVideo) {
          addLocalMedia(file)
          break // Play the first video file
        }
      }
    }

    window.addEventListener('dragenter', onDragEnter)
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('dragleave', onDragLeave)
    window.addEventListener('drop', onDrop)

    return () => {
      window.removeEventListener('dragenter', onDragEnter)
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('dragleave', onDragLeave)
      window.removeEventListener('drop', onDrop)
    }
  }, [addLocalMedia])

  if (!isDragging) return null

  return (
    <div className="dropzone-overlay" aria-hidden="true">
      <div className="dropzone-card">
        <div className="dropzone-glow" />
        <div className="dropzone-icon">
          <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="1.8">
            <rect x="2" y="2" width="20" height="20" rx="4" />
            <path d="M10 8l6 4-6 4V8z" fill="currentColor" />
            <path d="M2 7h20M2 17h20" strokeLinecap="round" />
          </svg>
        </div>
        <h3>Solte seu vídeo aqui</h3>
        <p className="dropzone-subtitle">Transmita no telão em Ultra-HD sem travamentos</p>
        <div className="dropzone-tags">
          <span>MP4</span>
          <span>WebM</span>
          <span>MKV</span>
          <span>MOV</span>
          <span>4K / 60fps</span>
        </div>
      </div>
    </div>
  )
}

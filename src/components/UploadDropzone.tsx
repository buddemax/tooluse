import { useCallback, useRef, useState } from 'react'
import { useStore } from '../state/store'

interface Props {
  compact?: boolean
}

export function UploadDropzone({ compact }: Props) {
  const addFiles = useStore((s) => s.addFiles)
  const [drag, setDrag] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setDrag(false)
      if (e.dataTransfer.files?.length) void addFiles(e.dataTransfer.files)
    },
    [addFiles],
  )

  if (compact) {
    return (
      <>
        <button className="btn btn--primary" onClick={() => inputRef.current?.click()}>
          ＋ Bilder hinzufügen
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => e.target.files && void addFiles(e.target.files)}
        />
      </>
    )
  }

  return (
    <div
      className={`dropzone${drag ? ' drag' : ''}`}
      onClick={() => inputRef.current?.click()}
      onDragOver={(e) => {
        e.preventDefault()
        setDrag(true)
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={onDrop}
    >
      <div className="dropzone__icon">🖼️</div>
      <div className="dropzone__title">Bilder hierher ziehen</div>
      <div className="dropzone__hint">
        oder klicken zum Auswählen · JPG, PNG, WebP · Hunderte auf einmal möglich
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => e.target.files && void addFiles(e.target.files)}
      />
    </div>
  )
}

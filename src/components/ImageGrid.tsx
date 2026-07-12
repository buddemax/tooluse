import { useState } from 'react'
import { useStore } from '../state/store'
import { ImageCard } from './ImageCard'

export function ImageGrid() {
  const photos = useStore((s) => s.photos)
  const reorder = useStore((s) => s.reorder)
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [overIndex, setOverIndex] = useState<number | null>(null)

  const handleDragEnd = () => {
    if (dragIndex !== null && overIndex !== null && dragIndex !== overIndex) {
      reorder(dragIndex, overIndex)
    }
    setDragIndex(null)
    setOverIndex(null)
  }

  return (
    <div className="grid">
      {photos.map((photo, i) => (
        <ImageCard
          key={photo.id}
          photo={photo}
          index={i}
          isDragging={dragIndex === i}
          isDropTarget={overIndex === i && dragIndex !== i}
          onDragStart={setDragIndex}
          onDragEnter={setOverIndex}
          onDragEnd={handleDragEnd}
        />
      ))}
    </div>
  )
}

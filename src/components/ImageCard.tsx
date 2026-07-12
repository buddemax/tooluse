import { memo } from 'react'
import type { Photo } from '../types'
import { useStore } from '../state/store'

interface Props {
  photo: Photo
  index: number
  isDragging: boolean
  isDropTarget: boolean
  onDragStart: (i: number) => void
  onDragEnter: (i: number) => void
  onDragEnd: () => void
}

function ImageCardBase({
  photo,
  index,
  isDragging,
  isDropTarget,
  onDragStart,
  onDragEnter,
  onDragEnd,
}: Props) {
  const rotatePhoto = useStore((s) => s.rotatePhoto)
  const removePhoto = useStore((s) => s.removePhoto)
  const setCaption = useStore((s) => s.setCaption)

  // NOTE: the card root is a *drop target* but is NOT itself draggable — only the
  // handle is. A draggable ancestor hijacks click-drag inside the caption <input>
  // (cursor placement / text selection start a card drag), which makes captions
  // feel broken. Isolating drag to the handle keeps the field fully editable.
  return (
    <div
      className={`card${isDragging ? ' dragging' : ''}${isDropTarget ? ' drop-target' : ''}`}
      onDragEnter={() => onDragEnter(index)}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => e.preventDefault()}
    >
      <div className="card__idx">{index + 1}</div>
      <div className="card__tools">
        <button
          className="icon-btn handle"
          title="Ziehen zum Umsortieren"
          draggable
          onDragStart={(e) => {
            e.dataTransfer.effectAllowed = 'move'
            onDragStart(index)
          }}
          onDragEnd={onDragEnd}
        >
          ⠿
        </button>
        <button className="icon-btn" title="Drehen" onClick={() => rotatePhoto(photo.id, 1)}>
          ⟳
        </button>
        <button
          className="icon-btn danger"
          title="Entfernen"
          onClick={() => removePhoto(photo.id)}
        >
          ✕
        </button>
      </div>
      <div className="card__imgwrap">
        <img
          className="card__img"
          src={photo.src}
          alt={photo.name}
          loading="lazy"
          draggable={false}
          style={{ transform: `rotate(${photo.rotation}deg)` }}
        />
      </div>
      <input
        className="card__caption"
        placeholder="Beschreibung …"
        value={photo.caption}
        onChange={(e) => setCaption(photo.id, e.target.value)}
      />
    </div>
  )
}

export const ImageCard = memo(ImageCardBase)

import { useMemo } from 'react'
import { useStore } from '../state/store'
import { paginate, resolvePageDims } from '../utils/layout'
import type { PlacedCell, Rect } from '../types'

const PPM = 2.5 // preview pixels per millimeter

function px(v: number) {
  return `${v * PPM}px`
}

export function PreviewPane() {
  const photos = useStore((s) => s.photos)
  const settings = useStore((s) => s.settings)
  const doc = useMemo(() => paginate(photos, settings), [photos, settings])
  const dims = resolvePageDims(settings)

  const captionCls = settings.captionPosition === 'overlay' ? 'pcell__cap overlay' : 'pcell__cap'

  return (
    <div className="pages">
      {settings.cover.enabled && (
        <div className="sheet" style={{ width: px(dims.w), height: px(dims.h) }}>
          <span className="sheet__label">Deckblatt</span>
          <div className="pcover">
            {settings.cover.logoSrc && (
              <img
                src={settings.cover.logoSrc}
                alt="Logo"
                style={{ maxWidth: '50%', maxHeight: px(60), objectFit: 'contain' }}
              />
            )}
            <div
              style={{
                fontFamily: 'var(--serif)',
                fontSize: px(11),
                color: settings.accent,
                fontWeight: 600,
                lineHeight: 1.15,
              }}
            >
              {settings.cover.title}
            </div>
            {settings.cover.subtitle && (
              <div style={{ fontSize: px(5), color: '#555' }}>{settings.cover.subtitle}</div>
            )}
          </div>
        </div>
      )}

      {doc.pages.map((page) => (
        <div
          key={page.index}
          className="sheet"
          style={{ width: px(page.widthMm), height: px(page.heightMm) }}
        >
          <span className="sheet__label">Seite {page.index + 1}</span>

          {settings.docTitle.trim() && (
            <div
              className="phead"
              style={{
                left: px(page.marginMm),
                top: px(page.marginMm - 2),
                fontSize: px(4.5),
                borderBottom: `1px solid ${settings.accent}`,
                paddingBottom: px(1),
                width: px(page.widthMm - page.marginMm * 2),
              }}
            >
              {settings.docTitle}
            </div>
          )}

          {page.index === 0 && settings.pageTitle.trim() && (
            <div
              className="ptitle"
              style={{
                position: 'absolute',
                left: px(page.marginMm),
                top: px(page.marginMm + (settings.docTitle.trim() ? 10 : 0)),
                width: px(page.widthMm - page.marginMm * 2),
                fontFamily: 'var(--serif)',
                fontWeight: 700,
                fontSize: px(7),
                lineHeight: 1.1,
                color: settings.accent,
                borderBottom: `1px solid ${settings.accent}`,
                paddingBottom: px(2),
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {settings.pageTitle}
            </div>
          )}

          {page.cells.map((cell) => (
            <div key={cell.photo.id} style={{ position: 'absolute', inset: 0 }}>
              <CellViewWrapper cell={cell} fit={settings.fit} captionCls={captionCls} />
            </div>
          ))}

          {settings.showPageNumbers && (
            <div
              className="pnum"
              style={{
                left: 0,
                width: px(page.widthMm),
                top: px(page.heightMm - page.marginMm / 2 - 3),
              }}
            >
              {page.index + 1} / {doc.pages.length}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

// Wrapper applies the caption class (overlay vs below) around the cell view.
function CellViewWrapper({
  cell,
  fit,
  captionCls,
}: {
  cell: PlacedCell
  fit: 'contain' | 'cover'
  captionCls: string
}) {
  const { image, caption, photo } = cell
  const settings = useStore((s) => s.settings)
  const swap = photo.rotation === 90 || photo.rotation === 270
  const boxW = (swap ? image.h : image.w) * PPM
  const boxH = (swap ? image.w : image.h) * PPM
  const capStyle = (c: Rect) => ({
    left: px(c.x),
    top: px(c.y),
    width: px(c.w),
    height: px(c.h),
    fontSize: `${Math.max(6, (settings.captionFontPt / 2.83) * PPM)}px`,
    padding: `${px(0.6)} ${px(1)}`,
  })
  return (
    <>
      <div
        className="pcell"
        style={{ left: px(image.x), top: px(image.y), width: px(image.w), height: px(image.h) }}
      >
        <img
          src={photo.src}
          alt={photo.name}
          style={{
            position: 'absolute',
            left: '50%',
            top: '50%',
            width: boxW,
            height: boxH,
            objectFit: fit,
            transform: `translate(-50%, -50%) rotate(${photo.rotation}deg)`,
          }}
        />
      </div>
      {caption && photo.caption.trim() && (
        <div className={captionCls} style={capStyle(caption)}>
          {photo.caption}
        </div>
      )}
    </>
  )
}

// Pure pagination + geometry engine (millimeters). Shared by the live preview,
// the PDF exporter and the DOCX exporter so all three render identically.

import {
  DEFAULT_SETTINGS,
  PAGE_DIMENSIONS,
  type Document,
  type PageLayout,
  type PlacedCell,
  type Photo,
  type Rect,
  type Settings,
} from '../types'

// Effective page box in mm after applying page orientation.
export function resolvePageDims(settings: Settings): { w: number; h: number } {
  const base = PAGE_DIMENSIONS[settings.pageSize]
  if (settings.orientation === 'landscape') return { w: base.h, h: base.w }
  return { w: base.w, h: base.h } // portrait / square / auto -> portrait sheet
}

// Aspect ratio (w/h) a single image cell should aim for.
function targetCellAspect(shape: Settings['cellShape']): number {
  switch (shape) {
    case 'portrait':
      return 3 / 4
    case 'landscape':
      return 4 / 3
    case 'square':
      return 1
    default:
      return 0 // auto -> derived from grid
  }
}

// Pick a column count that keeps cells close to the desired shape.
export function computeColumns(settings: Settings, contentW: number, contentH: number): number {
  if (settings.columns && settings.columns > 0) return Math.min(settings.columns, settings.perPage)
  const n = Math.max(1, settings.perPage)
  const targetAspect = targetCellAspect(settings.cellShape)
  let best = 1
  let bestScore = Infinity
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols)
    const cellW = (contentW - settings.gapMm * (cols - 1)) / cols
    const cellH = (contentH - settings.gapMm * (rows - 1)) / rows
    if (cellW <= 0 || cellH <= 0) continue
    const aspect = cellW / cellH
    // score: prefer target aspect (or squarish for auto) + fewer empty trailing cells
    const aspectRef = targetAspect || 1
    const aspectScore = Math.abs(Math.log(aspect / aspectRef))
    const wasteScore = (cols * rows - n) * 0.15
    const score = aspectScore + wasteScore
    if (score < bestScore) {
      bestScore = score
      best = cols
    }
  }
  return best
}

function rotatedAspect(p: Photo): number {
  const swap = p.rotation === 90 || p.rotation === 270
  const w = swap ? p.height : p.width
  const h = swap ? p.width : p.height
  return h === 0 ? 1 : w / h
}

// Fit an image of aspect `imgAspect` into `box` per fit mode, centered.
export function fitRect(box: Rect, imgAspect: number, fit: Settings['fit']): Rect {
  const boxAspect = box.w / box.h
  let w: number
  let h: number
  const fillWide = fit === 'cover' ? imgAspect < boxAspect : imgAspect > boxAspect
  if (fillWide) {
    w = box.w
    h = box.w / imgAspect
  } else {
    h = box.h
    w = box.h * imgAspect
  }
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h }
}

function placeCell(photo: Photo, frame: Rect, settings: Settings): PlacedCell {
  const hasCaption =
    settings.captionPosition !== 'none' && photo.caption.trim().length >= 0 &&
    settings.captionPosition === 'below'
  let imageBox = frame
  let caption: Rect | null = null
  if (settings.captionPosition === 'below') {
    const capH = Math.min(settings.captionHeightMm, frame.h * 0.5)
    imageBox = { x: frame.x, y: frame.y, w: frame.w, h: frame.h - capH }
    caption = { x: frame.x, y: frame.y + frame.h - capH, w: frame.w, h: capH }
  }
  const image = fitRect(imageBox, rotatedAspect(photo), settings.fit)
  // Overlay caption sits at the bottom of the image itself.
  if (settings.captionPosition === 'overlay') {
    const capH = Math.min(settings.captionHeightMm, image.h * 0.4)
    caption = { x: image.x, y: image.y + image.h - capH, w: image.w, h: capH }
  }
  void hasCaption
  return { photo, frame, image, caption }
}

// Vertical space (mm) reserved at the top of the first content page for the
// large page title. Shared with pdfExport/PreviewPane so all three agree.
export const TITLE_BAND_MM = 14

export function paginate(photos: Photo[], settings: Settings): Document {
  const { w: pageW, h: pageH } = resolvePageDims(settings)
  const m = settings.marginMm
  const headerH = settings.docTitle.trim() ? 10 : 0
  const titleH = settings.pageTitle.trim() ? TITLE_BAND_MM : 0
  const contentX = m
  const contentY = m + headerH
  const contentW = pageW - m * 2
  const contentH = pageH - m * 2 - headerH

  // Columns stay identical across pages; only the first page's rows are shorter
  // when a page title reserves a band at the top, so its images do not overlap.
  const cols = computeColumns(settings, contentW, contentH)
  const rows = Math.max(1, Math.ceil(settings.perPage / cols))
  const cellW = (contentW - settings.gapMm * (cols - 1)) / cols
  const cellH = (contentH - settings.gapMm * (rows - 1)) / rows
  const cellHFirst = Math.max(1, (contentH - titleH - settings.gapMm * (rows - 1)) / rows)

  const pages: PageLayout[] = []
  const perPage = settings.perPage
  for (let i = 0; i < photos.length; i += perPage) {
    const isFirst = pages.length === 0
    const rowH = isFirst ? cellHFirst : cellH
    const topY = isFirst ? contentY + titleH : contentY
    const slice = photos.slice(i, i + perPage)
    const cells: PlacedCell[] = slice.map((photo, idx) => {
      const r = Math.floor(idx / cols)
      const c = idx % cols
      const frame: Rect = {
        x: contentX + c * (cellW + settings.gapMm),
        y: topY + r * (rowH + settings.gapMm),
        w: cellW,
        h: rowH,
      }
      return placeCell(photo, frame, settings)
    })
    pages.push({ index: pages.length, widthMm: pageW, heightMm: pageH, marginMm: m, cells })
  }
  if (pages.length === 0) {
    pages.push({ index: 0, widthMm: pageW, heightMm: pageH, marginMm: m, cells: [] })
  }
  return { pages, isCover: settings.cover.enabled }
}

export { DEFAULT_SETTINGS }

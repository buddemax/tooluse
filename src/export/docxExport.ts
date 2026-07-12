// Client-side Word (.docx) exporter. Runs fully in-browser via the `docx`
// library (v8.5.0). Builds a real Table grid so the output mirrors the PDF/
// preview layout produced by the shared pagination engine in utils/layout.ts.
//
// All geometry originates in millimeters (from resolvePageDims/computeColumns)
// and is converted to the units docx expects:
//   - page size & margins -> twips  (1 mm = 56.6929 twips)
//   - image dimensions     -> pixels at 96 dpi (px = mm / 25.4 * 96)

import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  type IImageOptions,
  type ISectionOptions,
} from 'docx'

import type { Photo, Settings } from '../types'
import { computeColumns, resolvePageDims } from '../utils/layout'
import { rasterizePhoto } from './raster'

// ---- Unit conversion helpers -------------------------------------------------

const TWIPS_PER_MM = 56.6929

const mmToTwips = (mm: number): number => Math.round(mm * TWIPS_PER_MM)
const mmToPx = (mm: number): number => Math.round((mm / 25.4) * 96)

// Reserved header band height (mm) on content pages when a docTitle is set.
// Mirrors the value used by paginate() in utils/layout.ts.
const HEADER_MM = 10

// Small inner padding inside each grid cell (mm) so images do not touch borders.
const CELL_PADDING_MM = 1

// ---- Small local utilities ---------------------------------------------------

// Normalize a hex accent color to a bare 6-digit RRGGBB string that docx wants.
// Falls back to a neutral dark tone when the input is not a usable hex value.
function normalizeHex(hex: string): string {
  const cleaned = hex.replace('#', '').trim()
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) return cleaned.toUpperCase()
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return cleaned
      .split('')
      .map((c) => c + c)
      .join('')
      .toUpperCase()
  }
  return '333333'
}

// Decode a data URL (e.g. the cover logo) into an ArrayBuffer for embedding.
function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer {
  const base64 = dataUrl.split(',')[1] ?? ''
  const bin = atob(base64)
  const len = bin.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i)
  return bytes.buffer
}

// Read the pixel dimensions of an image encoded in a data URL, so cover logos
// can be scaled to a sensible display size while keeping their aspect ratio.
function imageSizeFromDataUrl(dataUrl: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight })
    img.onerror = () => reject(new Error('Logo konnte nicht geladen werden.'))
    img.src = dataUrl
  })
}

// docx v8.5.0 auto-detects PNG/JPEG from the binary data, so no `type` field is
// passed. transformation.{width,height} are pixels.
function makeImageRun(data: ArrayBuffer, width: number, height: number): ImageRun {
  const opts: IImageOptions = {
    data,
    transformation: { width: Math.max(1, width), height: Math.max(1, height) },
  }
  return new ImageRun(opts)
}

// Contain-fit an image of the given rotated aspect ratio into a box (px),
// centered, so nothing overflows the grid cell.
function containFit(
  boxW: number,
  boxH: number,
  aspect: number,
): { width: number; height: number } {
  if (!isFinite(aspect) || aspect <= 0) return { width: boxW, height: boxH }
  const boxAspect = boxW / boxH
  if (aspect > boxAspect) {
    const width = boxW
    return { width, height: width / aspect }
  }
  const height = boxH
  return { width: height * aspect, height }
}

// Rotated aspect ratio (w/h) of a photo, accounting for 90/270 deg rotations.
function rotatedAspect(p: Photo): number {
  const swap = p.rotation === 90 || p.rotation === 270
  const w = swap ? p.height : p.width
  const h = swap ? p.width : p.height
  return h === 0 ? 1 : w / h
}

// ---- Grid geometry -----------------------------------------------------------

interface GridGeometry {
  columns: number
  contentWmm: number
  cellWmm: number // usable cell box width (mm), before padding
  cellHmm: number // usable cell box height (mm), before padding
  cellWtwips: number
}

function computeGrid(settings: Settings, pageWmm: number, pageHmm: number): GridGeometry {
  const m = settings.marginMm
  const headerH = settings.docTitle.trim() ? HEADER_MM : 0
  const contentWmm = Math.max(1, pageWmm - m * 2)
  const contentHmm = Math.max(1, pageHmm - m * 2 - headerH)

  const columns = Math.max(1, computeColumns(settings, contentWmm, contentHmm))
  const rows = Math.max(1, Math.ceil(settings.perPage / columns))

  const cellWmm = Math.max(1, (contentWmm - settings.gapMm * (columns - 1)) / columns)
  const cellHmm = Math.max(1, (contentHmm - settings.gapMm * (rows - 1)) / rows)

  return {
    columns,
    contentWmm,
    cellWmm,
    cellHmm,
    cellWtwips: mmToTwips(contentWmm / columns),
  }
}

// ---- Cell construction -------------------------------------------------------

const NO_BORDER = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } as const

const CELL_BORDERS = {
  top: NO_BORDER,
  bottom: NO_BORDER,
  left: NO_BORDER,
  right: NO_BORDER,
} as const

// Build a single grid cell containing the fitted image and (optionally) a
// caption paragraph below/overlaid. `raster` is null for empty trailing cells.
function buildCell(
  photo: Photo | null,
  raster: { data: ArrayBuffer; aspect: number } | null,
  geo: GridGeometry,
  settings: Settings,
): TableCell {
  const children: Paragraph[] = []

  if (photo && raster) {
    const hasCaptionBelow =
      settings.captionPosition === 'below' && photo.caption.trim().length > 0
    const captionReserveMm =
      hasCaptionBelow ? Math.min(settings.captionHeightMm, geo.cellHmm * 0.5) : 0

    const boxWmm = Math.max(1, geo.cellWmm - CELL_PADDING_MM * 2)
    const boxHmm = Math.max(1, geo.cellHmm - captionReserveMm - CELL_PADDING_MM * 2)

    const fit = containFit(mmToPx(boxWmm), mmToPx(boxHmm), raster.aspect)
    const imageRun = makeImageRun(raster.data, fit.width, fit.height)

    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [imageRun],
      }),
    )

    if (
      (settings.captionPosition === 'below' || settings.captionPosition === 'overlay') &&
      photo.caption.trim().length > 0
    ) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 40, after: 0 },
          children: [
            new TextRun({
              text: photo.caption.trim(),
              size: Math.max(2, Math.round(settings.captionFontPt * 2)), // half-points
            }),
          ],
        }),
      )
    }
  } else {
    // Empty trailing cell: keep an empty paragraph so the cell renders cleanly.
    children.push(new Paragraph({ children: [] }))
  }

  return new TableCell({
    children,
    verticalAlign: VerticalAlign.CENTER,
    borders: CELL_BORDERS,
    width: { size: geo.cellWtwips, type: WidthType.DXA },
    margins: { top: 40, bottom: 40, left: 40, right: 40, marginUnitType: WidthType.DXA },
  })
}

// Build the grid Table for one page (a chunk of photos), given the already
// rasterized image buffers keyed by index within the chunk.
function buildPageTable(
  chunk: Photo[],
  rasters: ReadonlyArray<{ data: ArrayBuffer; aspect: number }>,
  geo: GridGeometry,
  settings: Settings,
): Table {
  const columns = geo.columns
  const rowCount = Math.max(1, Math.ceil(chunk.length / columns))
  const rows: TableRow[] = []

  for (let r = 0; r < rowCount; r++) {
    const cells: TableCell[] = []
    for (let c = 0; c < columns; c++) {
      const idx = r * columns + c
      const photo = idx < chunk.length ? chunk[idx] : null
      const raster = idx < chunk.length ? rasters[idx] : null
      cells.push(buildCell(photo, raster, geo, settings))
    }
    rows.push(new TableRow({ children: cells }))
  }

  return new Table({
    rows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    columnWidths: Array.from({ length: columns }, () => geo.cellWtwips),
    borders: {
      top: NO_BORDER,
      bottom: NO_BORDER,
      left: NO_BORDER,
      right: NO_BORDER,
      insideHorizontal: NO_BORDER,
      insideVertical: NO_BORDER,
    },
  })
}

// ---- Cover section -----------------------------------------------------------

async function buildCoverChildren(settings: Settings): Promise<(Paragraph | Table)[]> {
  const children: Paragraph[] = []
  const accent = normalizeHex(settings.accent)

  if (settings.cover.logoSrc) {
    try {
      const buffer = dataUrlToArrayBuffer(settings.cover.logoSrc)
      const { width, height } = await imageSizeFromDataUrl(settings.cover.logoSrc)
      const maxPx = mmToPx(60) // cap the logo at ~60mm on its longer side
      const aspect = height === 0 ? 1 : width / height
      const display =
        aspect >= 1
          ? { width: maxPx, height: Math.round(maxPx / aspect) }
          : { width: Math.round(maxPx * aspect), height: maxPx }
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 400 },
          children: [makeImageRun(buffer, display.width, display.height)],
        }),
      )
    } catch (error) {
      // A broken logo must not abort the whole export; skip it and continue.
      console.error('Cover-Logo konnte nicht eingebettet werden:', error)
    }
  }

  // Vertical breathing room above the title.
  children.push(new Paragraph({ spacing: { before: 1200 }, children: [] }))

  if (settings.cover.title.trim().length > 0) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        heading: HeadingLevel.TITLE,
        spacing: { after: 240 },
        children: [
          new TextRun({ text: settings.cover.title.trim(), bold: true, size: 72, color: accent }),
        ],
      }),
    )
  }

  if (settings.cover.subtitle.trim().length > 0) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ text: settings.cover.subtitle.trim(), size: 32, color: '555555' })],
      }),
    )
  }

  return children
}

// ---- Content section ---------------------------------------------------------

function buildContentChildren(
  pages: ReadonlyArray<{
    chunk: Photo[]
    rasters: ReadonlyArray<{ data: ArrayBuffer; aspect: number }>
  }>,
  geo: GridGeometry,
  settings: Settings,
): (Paragraph | Table)[] {
  const children: (Paragraph | Table)[] = []
  const accent = normalizeHex(settings.accent)
  const title = settings.docTitle.trim()
  const pageTitle = settings.pageTitle.trim()

  // Large heading placed once at the top of the first content page.
  const pageTitleParagraph = (): Paragraph =>
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 200 },
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: accent, space: 4 } },
      children: [new TextRun({ text: pageTitle, bold: true, size: 40, color: accent })],
    })

  if (pages.length === 0) {
    // Empty document: still emit a valid (blank) content page.
    if (pageTitle) children.push(pageTitleParagraph())
    if (title) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { after: 160 },
          children: [new TextRun({ text: title, bold: true, color: accent })],
        }),
      )
    }
    children.push(new Paragraph({ children: [] }))
    return children
  }

  pages.forEach((page, pageIndex) => {
    // Page break before every page except the first, so each chunk starts fresh.
    if (pageIndex > 0) {
      children.push(new Paragraph({ children: [new PageBreak()] }))
    }
    if (pageIndex === 0 && pageTitle) children.push(pageTitleParagraph())
    if (title) {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { after: 160 },
          children: [new TextRun({ text: title, bold: true, color: accent })],
        }),
      )
    }
    children.push(buildPageTable(page.chunk, page.rasters, geo, settings))
  })

  return children
}

// ---- Section assembly --------------------------------------------------------

function pageProperties(settings: Settings, pageWmm: number, pageHmm: number) {
  const orientation =
    pageWmm > pageHmm ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT
  const marginTwips = mmToTwips(settings.marginMm)
  return {
    page: {
      size: {
        width: mmToTwips(pageWmm),
        height: mmToTwips(pageHmm),
        orientation,
      },
      margin: {
        top: marginTwips,
        bottom: marginTwips,
        left: marginTwips,
        right: marginTwips,
      },
    },
  }
}

function pageNumberFooter(): Footer {
  return new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '888888' })],
      }),
    ],
  })
}

// ---- Public API --------------------------------------------------------------

export async function exportDocx(
  photos: Photo[],
  settings: Settings,
  onProgress?: (pct: number, label: string) => void,
): Promise<Blob> {
  const report = (pct: number, label: string): void => {
    if (onProgress) onProgress(pct, label)
  }

  const { w: pageWmm, h: pageHmm } = resolvePageDims(settings)
  const geo = computeGrid(settings, pageWmm, pageHmm)

  // 1) Chunk photos into pages of `perPage`.
  const perPage = Math.max(1, settings.perPage)
  const chunks: Photo[][] = []
  for (let i = 0; i < photos.length; i += perPage) {
    chunks.push(photos.slice(i, i + perPage))
  }

  // 2) Rasterize every photo, reporting progress. `cover` fit crops each image
  //    to the cell aspect ratio; `contain` keeps the full frame.
  const cellAspect = geo.cellWmm / geo.cellHmm
  const total = photos.length
  const pages: {
    chunk: Photo[]
    rasters: { data: ArrayBuffer; aspect: number }[]
  }[] = []

  let done = 0
  for (const chunk of chunks) {
    const rasters: { data: ArrayBuffer; aspect: number }[] = []
    for (const photo of chunk) {
      try {
        const result = await rasterizePhoto(photo, {
          cropAspect: settings.fit === 'cover' ? cellAspect : undefined,
          mime: 'image/png',
          quality: 0.85,
        })
        const aspect =
          settings.fit === 'cover' ? cellAspect : rotatedAspect(photo)
        rasters.push({ data: result.arrayBuffer, aspect })
      } catch (error) {
        console.error(`Bild "${photo.name}" konnte nicht verarbeitet werden:`, error)
        throw new Error(
          `Das Bild "${photo.name}" konnte nicht für den Word-Export verarbeitet werden.`,
        )
      }
      done += 1
      report(total === 0 ? 1 : done / total, `Bild ${done} von ${total} …`)
    }
    pages.push({ chunk, rasters })
  }

  // 3) Build sections. Cover (if enabled) is its own section so content starts
  //    on a fresh page.
  const sections: ISectionOptions[] = []

  if (settings.cover.enabled) {
    const coverChildren = await buildCoverChildren(settings)
    sections.push({
      properties: pageProperties(settings, pageWmm, pageHmm),
      children: coverChildren.length > 0 ? coverChildren : [new Paragraph({ children: [] })],
    })
  }

  const contentChildren = buildContentChildren(pages, geo, settings)
  sections.push({
    properties: pageProperties(settings, pageWmm, pageHmm),
    footers: settings.showPageNumbers ? { default: pageNumberFooter() } : undefined,
    children:
      contentChildren.length > 0 ? contentChildren : [new Paragraph({ children: [] })],
  })

  // 4) Pack into a Blob.
  report(1, 'Word-Datei wird gepackt …')
  try {
    const doc = new Document({ sections })
    return await Packer.toBlob(doc)
  } catch (error) {
    console.error('Word-Datei konnte nicht erzeugt werden:', error)
    throw new Error('Die Word-Datei konnte nicht erzeugt werden.')
  }
}

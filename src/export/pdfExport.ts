// Client-side PDF exporter. Renders an optional cover page plus paginated
// content pages entirely in the browser using jsPDF. All geometry comes from
// the shared layout engine (millimeters, origin top-left) so the exported PDF
// matches the live preview one-to-one.

import { GState, jsPDF } from 'jspdf'
import type { Photo, Settings } from '../types'
import { paginate, resolvePageDims, TITLE_BAND_MM } from '../utils/layout'
import { rasterizePhoto } from './raster'

interface Rgb {
  r: number
  g: number
  b: number
}

// Parse '#rrggbb' (or 'rrggbb') into 0-255 channels. Falls back to black on
// any malformed input so a bad accent value never aborts the export.
function hexToRgb(hex: string): Rgb {
  const clean = hex.trim().replace(/^#/, '')
  if (clean.length !== 6 || /[^0-9a-fA-F]/.test(clean)) {
    return { r: 0, g: 0, b: 0 }
  }
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  }
}

// jsPDF wants an image format token, not a MIME type.
function mimeToFormat(mime: string): 'PNG' | 'JPEG' {
  return mime === 'image/png' ? 'PNG' : 'JPEG'
}

// Natural pixel size of a data URL image, needed to place the cover logo while
// preserving its aspect ratio.
function measureImage(dataUrl: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight })
    img.onerror = () => reject(new Error('Logo konnte nicht geladen werden.'))
    img.src = dataUrl
  })
}

const LOGO_MAX_MM = 60

// Draw the cover page: optional centered logo near the top, large centered
// title in the accent color, and a subtitle beneath it.
async function renderCover(doc: jsPDF, settings: Settings, pageW: number): Promise<void> {
  const cover = settings.cover
  let cursorY = 40

  if (cover.logoSrc) {
    try {
      const { w: pxW, h: pxH } = await measureImage(cover.logoSrc)
      const aspect = pxH > 0 ? pxW / pxH : 1
      let logoW = LOGO_MAX_MM
      let logoH = LOGO_MAX_MM
      if (aspect >= 1) {
        logoH = LOGO_MAX_MM / aspect
      } else {
        logoW = LOGO_MAX_MM * aspect
      }
      const logoX = (pageW - logoW) / 2
      doc.addImage(cover.logoSrc, mimeToFormat('image/png'), logoX, cursorY, logoW, logoH)
      cursorY += logoH + 20
    } catch (error) {
      // A broken logo should not abort the whole export; skip it.
      console.error('Cover-Logo übersprungen:', error)
      cursorY += 20
    }
  }

  const title = cover.title.trim()
  if (title) {
    const accent = hexToRgb(settings.accent)
    doc.setTextColor(accent.r, accent.g, accent.b)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(32)
    cursorY += 20
    doc.text(title, pageW / 2, cursorY, { align: 'center' })
    cursorY += 14
  }

  const subtitle = cover.subtitle.trim()
  if (subtitle) {
    doc.setTextColor(90, 90, 90)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(16)
    doc.text(subtitle, pageW / 2, cursorY, { align: 'center' })
  }
}

// Draw the small document header plus a thin accent rule on a content page.
function renderHeader(doc: jsPDF, settings: Settings, margin: number, pageW: number): void {
  const title = settings.docTitle.trim()
  if (!title) return
  const accent = hexToRgb(settings.accent)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(60, 60, 60)
  const baselineY = margin - 3
  doc.text(title, margin, baselineY)
  doc.setDrawColor(accent.r, accent.g, accent.b)
  doc.setLineWidth(0.3)
  doc.line(margin, baselineY + 1.5, pageW - margin, baselineY + 1.5)
}

// Draw the large page title inside the reserved band at the top of the first
// content page. Bold, accent-colored, with a thin rule beneath it.
function renderPageTitle(doc: jsPDF, settings: Settings, margin: number, headerH: number, pageW: number): void {
  const title = settings.pageTitle.trim()
  if (!title) return
  const accent = hexToRgb(settings.accent)
  const bandTop = margin + headerH
  const availW = pageW - margin * 2
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(20)
  doc.setTextColor(accent.r, accent.g, accent.b)
  // Truncate to a single line that fits the content width.
  const [line] = doc.splitTextToSize(title, availW) as string[]
  const baselineY = bandTop + 7
  doc.text(line, margin, baselineY)
  doc.setDrawColor(accent.r, accent.g, accent.b)
  doc.setLineWidth(0.4)
  doc.line(margin, bandTop + TITLE_BAND_MM - 3, pageW - margin, bandTop + TITLE_BAND_MM - 3)
}

// Draw the centered `n / total` page number in the bottom margin.
function renderPageNumber(
  doc: jsPDF,
  pageNumber: number,
  totalPages: number,
  pageW: number,
  pageH: number,
  margin: number,
): void {
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(120, 120, 120)
  const y = pageH - margin / 2
  doc.text(`${pageNumber} / ${totalPages}`, pageW / 2, y, { align: 'center' })
}

// mm -> pt for caption line-height math (jsPDF font sizes are points).
const MM_PER_PT = 25.4 / 72

// Draw a caption, truncated to fit the caption rect. 'overlay' captions get a
// semi-transparent dark rounded plate with white text; 'below' captions are
// dark text on the page background.
function renderCaption(
  doc: jsPDF,
  text: string,
  rect: { x: number; y: number; w: number; h: number },
  fontPt: number,
  overlay: boolean,
): void {
  const padX = 2
  const availW = Math.max(1, rect.w - padX * 2)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(fontPt)

  const allLines = doc.splitTextToSize(text, availW) as string[]
  const lineHeightMm = fontPt * MM_PER_PT * 1.15
  const maxLines = Math.max(1, Math.floor(rect.h / lineHeightMm))
  const lines = allLines.slice(0, maxLines)
  if (lines.length === 0) return

  const blockH = lines.length * lineHeightMm

  if (overlay) {
    const plateH = Math.min(rect.h, blockH + 2)
    const plateY = rect.y + rect.h - plateH
    doc.saveGraphicsState()
    doc.setGState(new GState({ opacity: 0.45 }))
    doc.setFillColor(0, 0, 0)
    doc.roundedRect(rect.x, plateY, rect.w, plateH, 1.2, 1.2, 'F')
    doc.restoreGraphicsState()
    doc.setTextColor(255, 255, 255)
  } else {
    doc.setTextColor(40, 40, 40)
  }

  const centerX = rect.x + rect.w / 2
  // Vertically center the text block within the caption rect.
  const startY = rect.y + (rect.h - blockH) / 2 + lineHeightMm * 0.75
  lines.forEach((line, i) => {
    doc.text(line, centerX, startY + i * lineHeightMm, { align: 'center' })
  })
}

/**
 * Build the photobook PDF fully in-browser and return it as a Blob.
 *
 * @param photos    ordered images to lay out
 * @param settings  document/layout settings (page size, cover, captions, ...)
 * @param onProgress optional 0..1 progress callback with a German status label
 */
export async function exportPdf(
  photos: Photo[],
  settings: Settings,
  onProgress?: (pct: number, label: string) => void,
): Promise<Blob> {
  const report = (pct: number, label: string): void => {
    if (onProgress) onProgress(pct, label)
  }

  try {
    const { w: pageW, h: pageH } = resolvePageDims(settings)
    const orientation: 'portrait' | 'landscape' = pageW > pageH ? 'landscape' : 'portrait'

    const doc = new jsPDF({
      unit: 'mm',
      orientation,
      format: [pageW, pageH],
    })

    let firstPageConsumed = false
    const startPage = (): void => {
      if (firstPageConsumed) {
        doc.addPage([pageW, pageH], orientation)
      }
      firstPageConsumed = true
    }

    // ---- Cover page ----
    if (settings.cover.enabled) {
      startPage()
      await renderCover(doc, settings, pageW)
    }

    // ---- Content pages ----
    const layout = paginate(photos, settings)
    const totalImages = layout.pages.reduce((sum, page) => sum + page.cells.length, 0)
    let imagesDone = 0

    const headerH = settings.docTitle.trim() ? 10 : 0
    for (const page of layout.pages) {
      startPage()
      renderHeader(doc, settings, settings.marginMm, pageW)
      if (page.index === 0) {
        renderPageTitle(doc, settings, settings.marginMm, headerH, pageW)
      }

      for (const cell of page.cells) {
        const cropAspect =
          settings.fit === 'cover' && cell.image.h > 0
            ? cell.image.w / cell.image.h
            : undefined

        const raster = await rasterizePhoto(cell.photo, { cropAspect, quality: 0.85 })
        doc.addImage(
          raster.dataUrl,
          mimeToFormat(raster.mime),
          cell.image.x,
          cell.image.y,
          cell.image.w,
          cell.image.h,
        )

        if (cell.caption && cell.photo.caption.trim()) {
          renderCaption(
            doc,
            cell.photo.caption.trim(),
            cell.caption,
            settings.captionFontPt,
            settings.captionPosition === 'overlay',
          )
        }

        imagesDone += 1
        if (totalImages > 0) {
          report(imagesDone / totalImages, `Bild ${imagesDone} von ${totalImages} …`)
        }
      }
    }

    // ---- Page numbers (needs final page count) ----
    if (settings.showPageNumbers) {
      const coverPages = settings.cover.enabled ? 1 : 0
      const totalPages = doc.getNumberOfPages()
      for (let p = coverPages + 1; p <= totalPages; p++) {
        doc.setPage(p)
        renderPageNumber(doc, p - coverPages, totalPages - coverPages, pageW, pageH, settings.marginMm)
      }
    }

    report(1, 'PDF wird geschrieben …')
    return doc.output('blob')
  } catch (error) {
    console.error('PDF-Export fehlgeschlagen:', error)
    throw new Error('PDF-Export fehlgeschlagen. Bitte versuchen Sie es erneut.')
  }
}

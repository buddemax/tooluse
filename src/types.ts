// Shared domain types. Single source of truth for state + export modules.

export type Orientation = 'portrait' | 'landscape' | 'square' | 'auto'
export type PageSize = 'A4' | 'Letter'
export type CaptionPosition = 'below' | 'overlay' | 'none'
export type FitMode = 'contain' | 'cover'

// One uploaded image. `src` is a downscaled object-URL for fast preview/export.
// `full` holds the (optionally re-encoded) bytes used for document embedding.
export interface Photo {
  id: string
  name: string
  src: string // object URL of processed bitmap (JPEG/PNG)
  mime: string // 'image/jpeg' | 'image/png'
  width: number // processed pixel width
  height: number // processed pixel height
  bytes: number // processed byte size
  rotation: 0 | 90 | 180 | 270
  caption: string
}

// All document/layout settings. Serialized as the "template" preset.
export interface Settings {
  pageSize: PageSize
  orientation: Orientation // page orientation
  perPage: number // images per page
  columns: number // 0 = auto from perPage
  cellShape: Orientation // desired image cell shape
  fit: FitMode
  gapMm: number
  marginMm: number
  captionPosition: CaptionPosition
  captionFontPt: number
  captionHeightMm: number // reserved space for caption when 'below'
  showPageNumbers: boolean
  cover: {
    enabled: boolean
    title: string
    subtitle: string
    logoSrc: string | null // object URL
    logoName: string | null
  }
  docTitle: string // header title on content pages ('' = none)
  pageTitle: string // large heading on the first content page ('' = none)
  accent: string // hex accent color
}

// A template preset = Settings without volatile object URLs, plus optional
// embedded logo as data URL so it round-trips through JSON.
export interface TemplatePreset {
  kind: 'photobook-template'
  version: 1
  settings: Omit<Settings, 'cover'> & {
    cover: Omit<Settings['cover'], 'logoSrc'> & { logoDataUrl: string | null }
  }
}

// ---- Layout engine output (mm coordinates, origin top-left of page) ----

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface PlacedCell {
  photo: Photo
  frame: Rect // full cell box (image area + caption area)
  image: Rect // where the image bitmap is drawn (respects fit + caption space)
  caption: Rect | null // caption text box, null when no caption
}

export interface PageLayout {
  index: number
  widthMm: number
  heightMm: number
  marginMm: number
  cells: PlacedCell[]
}

export interface Document {
  pages: PageLayout[]
  isCover: boolean // true when pages[0] is a cover page (handled separately)
}

export const PAGE_DIMENSIONS: Record<PageSize, { w: number; h: number }> = {
  A4: { w: 210, h: 297 },
  Letter: { w: 215.9, h: 279.4 },
}

export const DEFAULT_SETTINGS: Settings = {
  pageSize: 'A4',
  orientation: 'portrait',
  perPage: 4,
  columns: 0,
  cellShape: 'auto',
  fit: 'contain',
  gapMm: 6,
  marginMm: 15,
  captionPosition: 'below',
  captionFontPt: 10,
  captionHeightMm: 8,
  showPageNumbers: true,
  cover: {
    enabled: false,
    title: 'Meine Fotosammlung',
    subtitle: '',
    logoSrc: null,
    logoName: null,
  },
  docTitle: '',
  pageTitle: '',
  accent: '#2490ef',
}

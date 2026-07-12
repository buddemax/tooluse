import { create } from 'zustand'
import { DEFAULT_SETTINGS, type Photo, type Settings } from '../types'
import { uid } from '../utils/id'
import { processFile, type ProcessedImage } from '../utils/imagePipeline'
import { fileToDataUrl, presetFromSettings, settingsFromPreset } from '../export/presets'

const MAX_DIM = 2000 // px longest edge for embedded bitmaps — sharp in print, small in RAM
const QUALITY = 0.82
const CONCURRENCY = 4

interface ImportProgress {
  active: boolean
  done: number
  total: number
}

interface AppState {
  photos: Photo[]
  settings: Settings
  selectedId: string | null
  importProgress: ImportProgress
  exportStatus: { active: boolean; label: string; pct: number }

  addFiles: (files: FileList | File[]) => Promise<void>
  removePhoto: (id: string) => void
  clearPhotos: () => void
  reorder: (from: number, to: number) => void
  setCaption: (id: string, caption: string) => void
  rotatePhoto: (id: string, dir: 1 | -1) => void
  select: (id: string | null) => void

  updateSettings: (patch: Partial<Settings>) => void
  updateCover: (patch: Partial<Settings['cover']>) => void
  setLogoFile: (file: File | null) => Promise<void>

  exportTemplate: () => string
  importTemplate: (json: string) => void

  setExportStatus: (s: Partial<AppState['exportStatus']>) => void
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
  onEach: () => void,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let cursor = 0
  async function worker() {
    while (cursor < items.length) {
      const i = cursor++
      results[i] = await fn(items[i], i)
      onEach()
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

export const useStore = create<AppState>((set, get) => ({
  photos: [],
  settings: DEFAULT_SETTINGS,
  selectedId: null,
  importProgress: { active: false, done: 0, total: 0 },
  exportStatus: { active: false, label: '', pct: 0 },

  addFiles: async (fileList) => {
    const all = Array.from(fileList).filter((f) => f.type.startsWith('image/'))
    if (all.length === 0) return
    set({ importProgress: { active: true, done: 0, total: all.length } })
    try {
      const processed = await mapWithConcurrency<File, { file: File; out: ProcessedImage } | null>(
        all,
        CONCURRENCY,
        async (file) => {
          try {
            const out = await processFile(file, { maxDim: MAX_DIM, quality: QUALITY })
            return { file, out }
          } catch (err) {
            console.error('Bild konnte nicht verarbeitet werden:', file.name, err)
            return null
          }
        },
        () =>
          set((s) => ({
            importProgress: { ...s.importProgress, done: s.importProgress.done + 1 },
          })),
      )
      const newPhotos: Photo[] = processed
        .filter((x): x is { file: File; out: ProcessedImage } => x !== null)
        .map(({ file, out }) => ({
          id: uid(),
          name: file.name,
          src: URL.createObjectURL(out.blob),
          mime: out.mime,
          width: out.width,
          height: out.height,
          bytes: out.blob.size,
          rotation: 0,
          caption: '',
        }))
      set((s) => ({ photos: [...s.photos, ...newPhotos] }))
    } finally {
      set({ importProgress: { active: false, done: 0, total: 0 } })
    }
  },

  removePhoto: (id) =>
    set((s) => {
      const target = s.photos.find((p) => p.id === id)
      if (target) URL.revokeObjectURL(target.src)
      return {
        photos: s.photos.filter((p) => p.id !== id),
        selectedId: s.selectedId === id ? null : s.selectedId,
      }
    }),

  clearPhotos: () =>
    set((s) => {
      s.photos.forEach((p) => URL.revokeObjectURL(p.src))
      return { photos: [], selectedId: null }
    }),

  reorder: (from, to) =>
    set((s) => {
      if (from === to || from < 0 || to < 0 || from >= s.photos.length || to >= s.photos.length)
        return s
      const next = s.photos.slice()
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return { photos: next }
    }),

  setCaption: (id, caption) =>
    set((s) => ({
      photos: s.photos.map((p) => (p.id === id ? { ...p, caption } : p)),
    })),

  rotatePhoto: (id, dir) =>
    set((s) => ({
      photos: s.photos.map((p) => {
        if (p.id !== id) return p
        const next = (((p.rotation + dir * 90) % 360) + 360) % 360
        return { ...p, rotation: next as Photo['rotation'] }
      }),
    })),

  select: (id) => set({ selectedId: id }),

  updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),

  updateCover: (patch) =>
    set((s) => ({ settings: { ...s.settings, cover: { ...s.settings.cover, ...patch } } })),

  setLogoFile: async (file) => {
    // Stored as a data URL: small, renders in <img>, embeds directly in exports
    // and round-trips through the template JSON without object-URL lifetime bugs.
    if (!file) {
      get().updateCover({ logoSrc: null, logoName: null })
      return
    }
    const dataUrl = await fileToDataUrl(file)
    get().updateCover({ logoSrc: dataUrl, logoName: file.name })
  },

  exportTemplate: () => {
    const preset = presetFromSettings(get().settings)
    return JSON.stringify(preset, null, 2)
  },

  importTemplate: (json) => {
    try {
      const parsed = JSON.parse(json)
      const merged = settingsFromPreset(parsed, get().settings)
      set({ settings: merged })
    } catch (err) {
      console.error('Vorlage ungültig:', err)
      throw new Error('Vorlage konnte nicht gelesen werden (ungültiges Format).')
    }
  },

  setExportStatus: (s) =>
    set((prev) => ({ exportStatus: { ...prev.exportStatus, ...s } })),
}))

// Convenience for logo file -> data URL when exporting a template.
export { fileToDataUrl }

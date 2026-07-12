import { useRef, useState } from 'react'
import { saveAs } from 'file-saver'
import { useStore } from '../state/store'

function baseName(settings: { docTitle: string; cover: { title: string } }): string {
  const raw = settings.docTitle.trim() || settings.cover.title.trim() || 'photobook'
  return raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'photobook'
}

export function Toolbar({ onToast }: { onToast: (msg: string, err?: boolean) => void }) {
  const photos = useStore((s) => s.photos)
  const settings = useStore((s) => s.settings)
  const setExportStatus = useStore((s) => s.setExportStatus)
  const exportTemplate = useStore((s) => s.exportTemplate)
  const importTemplate = useStore((s) => s.importTemplate)
  const clearPhotos = useStore((s) => s.clearPhotos)
  const [busy, setBusy] = useState(false)
  const tplInput = useRef<HTMLInputElement>(null)

  const runExport = async (kind: 'pdf' | 'docx') => {
    if (photos.length === 0) {
      onToast('Bitte zuerst Bilder hinzufügen.', true)
      return
    }
    setBusy(true)
    setExportStatus({ active: true, pct: 0, label: 'Wird vorbereitet …' })
    const onProgress = (pct: number, label: string) =>
      setExportStatus({ pct: Math.round(pct * 100), label })
    try {
      const name = baseName(settings)
      if (kind === 'pdf') {
        const { exportPdf } = await import('../export/pdfExport')
        const blob = await exportPdf(photos, settings, onProgress)
        saveAs(blob, `${name}.pdf`)
      } else {
        const { exportDocx } = await import('../export/docxExport')
        const blob = await exportDocx(photos, settings, onProgress)
        saveAs(blob, `${name}.docx`)
      }
      onToast(kind === 'pdf' ? 'PDF erstellt ✓' : 'Word-Datei erstellt ✓')
    } catch (err) {
      console.error(err)
      onToast(err instanceof Error ? err.message : 'Export fehlgeschlagen.', true)
    } finally {
      setBusy(false)
      setExportStatus({ active: false, pct: 0, label: '' })
    }
  }

  const saveTemplate = () => {
    const json = exportTemplate()
    saveAs(new Blob([json], { type: 'application/json' }), `${baseName(settings)}-vorlage.json`)
    onToast('Vorlage gespeichert ✓')
  }

  const loadTemplate = (file: File) => {
    const reader = new FileReader()
    reader.onload = () => {
      try {
        importTemplate(String(reader.result))
        onToast('Vorlage geladen ✓')
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Vorlage ungültig.', true)
      }
    }
    reader.readAsText(file)
  }

  return (
    <>
      <button className="btn btn--ghost btn--sm" onClick={saveTemplate}>
        ⬇ Vorlage
      </button>
      <button className="btn btn--ghost btn--sm" onClick={() => tplInput.current?.click()}>
        ⬆ Vorlage laden
      </button>
      {photos.length > 0 && (
        <button className="btn btn--danger btn--sm" onClick={clearPhotos}>
          Alle löschen
        </button>
      )}
      <input
        ref={tplInput}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => e.target.files?.[0] && loadTemplate(e.target.files[0])}
      />
      <button className="btn btn--sm" disabled={busy} onClick={() => runExport('docx')}>
        📄 Word
      </button>
      <button className="btn btn--primary btn--sm" disabled={busy} onClick={() => runExport('pdf')}>
        ⬇ PDF exportieren
      </button>
    </>
  )
}

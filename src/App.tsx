import { useEffect, useState } from 'react'
import { useStore } from './state/store'
import { UploadDropzone } from './components/UploadDropzone'
import { ImageGrid } from './components/ImageGrid'
import { SettingsPanel } from './components/SettingsPanel'
import { PreviewPane } from './components/PreviewPane'
import { Toolbar } from './components/Toolbar'
import { ProgressOverlay } from './components/ProgressOverlay'

type Tab = 'images' | 'preview'

export default function App() {
  const photos = useStore((s) => s.photos)
  const [tab, setTab] = useState<Tab>('images')
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(null)

  const showToast = (msg: string, err?: boolean) => setToast({ msg, err })

  useEffect(() => {
    if (!toast) return
    const t = window.setTimeout(() => setToast(null), 3200)
    return () => window.clearTimeout(t)
  }, [toast])

  const totalBytes = photos.reduce((a, p) => a + p.bytes, 0)
  const mb = (totalBytes / 1024 / 1024).toFixed(1)

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand__mark">
            PhotoBook <em>Studio</em>
          </span>
          <span className="brand__tag">Bilder → Word &amp; PDF · 100 % im Browser</span>
        </div>
        <div className="topbar__spacer" />
        {photos.length > 0 && (
          <span className="topbar__stat">
            {photos.length} {photos.length === 1 ? 'Bild' : 'Bilder'} · {mb} MB
          </span>
        )}
      </header>

      <aside className="sidebar">
        <SettingsPanel />
      </aside>

      <main className="main">
        <div className="main__bar">
          <div className="tabs">
            <button className={tab === 'images' ? 'active' : ''} onClick={() => setTab('images')}>
              Bilder
            </button>
            <button
              className={tab === 'preview' ? 'active' : ''}
              onClick={() => setTab('preview')}
            >
              Vorschau
            </button>
          </div>
          {photos.length > 0 && tab === 'images' && <UploadDropzone compact />}
          <div className="spacer" />
          <Toolbar onToast={showToast} />
        </div>

        <div className="stage">
          {tab === 'images' ? (
            photos.length === 0 ? (
              <div className="empty">
                <UploadDropzone />
                <p className="muted" style={{ textAlign: 'center', marginTop: 16 }}>
                  Alles läuft lokal in deinem Browser — keine Uploads, keine Server. Deine Bilder
                  verlassen das Gerät nicht.
                </p>
              </div>
            ) : (
              <ImageGrid />
            )
          ) : (
            <PreviewPane />
          )}
        </div>
      </main>

      <ProgressOverlay />
      {toast && <div className={`toast${toast.err ? ' err' : ''}`}>{toast.msg}</div>}
    </div>
  )
}

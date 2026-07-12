import { useStore } from '../state/store'

export function ProgressOverlay() {
  const imp = useStore((s) => s.importProgress)
  const exp = useStore((s) => s.exportStatus)

  if (imp.active) {
    const pct = imp.total ? Math.round((imp.done / imp.total) * 100) : 0
    return (
      <div className="overlay">
        <div className="overlay__card">
          <div className="overlay__title">Bilder werden verarbeitet</div>
          <div className="overlay__label">
            {imp.done} / {imp.total} — verkleinert &amp; optimiert
          </div>
          <div className="bar">
            <div className="bar__fill" style={{ width: `${pct}%` }} />
          </div>
        </div>
      </div>
    )
  }

  if (exp.active) {
    return (
      <div className="overlay">
        <div className="overlay__card">
          <div className="overlay__title">Export läuft</div>
          <div className="overlay__label">{exp.label}</div>
          <div className="bar">
            <div className="bar__fill" style={{ width: `${exp.pct}%` }} />
          </div>
        </div>
      </div>
    )
  }

  return null
}

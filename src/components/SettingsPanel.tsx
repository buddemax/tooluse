import { useRef } from 'react'
import { useStore } from '../state/store'
import type { Orientation, PageSize } from '../types'

function Seg<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T
  options: { v: T; label: string }[]
  onChange: (v: T) => void
}) {
  return (
    <div className="seg">
      {options.map((o) => (
        <button
          key={o.v}
          className={value === o.v ? 'active' : ''}
          onClick={() => onChange(o.v)}
          type="button"
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function SettingsPanel() {
  const s = useStore((st) => st.settings)
  const update = useStore((st) => st.updateSettings)
  const updateCover = useStore((st) => st.updateCover)
  const setLogoFile = useStore((st) => st.setLogoFile)
  const logoInput = useRef<HTMLInputElement>(null)
  const captionsOn = s.captionPosition !== 'none'

  return (
    <>
      <div className="panel">
        <div className="panel__title">
          <span className="dot" /> Seite
        </div>

        <div className="field">
          <span className="field__label">Format</span>
          <Seg<PageSize>
            value={s.pageSize}
            onChange={(v) => update({ pageSize: v })}
            options={[
              { v: 'A4', label: 'A4' },
              { v: 'Letter', label: 'Letter' },
            ]}
          />
        </div>

        <div className="field">
          <span className="field__label">Ausrichtung</span>
          <Seg<Orientation>
            value={s.orientation === 'landscape' ? 'landscape' : 'portrait'}
            onChange={(v) => update({ orientation: v })}
            options={[
              { v: 'portrait', label: 'Hoch' },
              { v: 'landscape', label: 'Quer' },
            ]}
          />
        </div>

        <div className="field">
          <span className="field__label">
            Bilder pro Seite <span className="val">{s.perPage}</span>
          </span>
          <input
            type="range"
            min={1}
            max={12}
            value={s.perPage}
            onChange={(e) => update({ perPage: Number(e.target.value) })}
          />
        </div>
      </div>

      <div className="panel">
        <div className="panel__title">
          <span className="dot" /> Beschreibungen
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={captionsOn}
            onChange={(e) => update({ captionPosition: e.target.checked ? 'below' : 'none' })}
          />
          Beschreibung unter jedem Bild
        </label>
        {captionsOn && (
          <div className="field">
            <span className="field__label">
              Schriftgröße <span className="val">{s.captionFontPt}pt</span>
            </span>
            <input
              type="range"
              min={7}
              max={16}
              value={s.captionFontPt}
              onChange={(e) => update({ captionFontPt: Number(e.target.value) })}
            />
          </div>
        )}
      </div>

      <div className="panel">
        <div className="panel__title">
          <span className="dot" /> Dokument
        </div>
        <div className="field">
          <span className="field__label">Titel in Kopfzeile</span>
          <input
            type="text"
            placeholder="z. B. Projektbericht 2026"
            value={s.docTitle}
            onChange={(e) => update({ docTitle: e.target.value })}
          />
        </div>
        <div className="field">
          <span className="field__label">Titel oben (1. Seite)</span>
          <input
            type="text"
            placeholder="z. B. Sommerurlaub 2026"
            value={s.pageTitle}
            onChange={(e) => update({ pageTitle: e.target.value })}
          />
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={s.showPageNumbers}
            onChange={(e) => update({ showPageNumbers: e.target.checked })}
          />
          Seitenzahlen anzeigen
        </label>
      </div>

      <div className="panel">
        <div className="panel__title">
          <span className="dot" /> Deckblatt
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={s.cover.enabled}
            onChange={(e) => updateCover({ enabled: e.target.checked })}
          />
          Deckblatt voranstellen
        </label>
        {s.cover.enabled && (
          <>
            <div className="field">
              <span className="field__label">Titel</span>
              <input
                type="text"
                value={s.cover.title}
                onChange={(e) => updateCover({ title: e.target.value })}
              />
            </div>
            <div className="field">
              <span className="field__label">Logo / Bild (optional)</span>
              <div className="row">
                <button
                  className="btn btn--sm"
                  type="button"
                  onClick={() => logoInput.current?.click()}
                >
                  {s.cover.logoSrc ? 'Ersetzen' : 'Hochladen'}
                </button>
                {s.cover.logoSrc && (
                  <button
                    className="btn btn--sm btn--danger"
                    type="button"
                    onClick={() => void setLogoFile(null)}
                  >
                    Entfernen
                  </button>
                )}
              </div>
              {s.cover.logoName && <span className="muted">{s.cover.logoName}</span>}
              <input
                ref={logoInput}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => e.target.files?.[0] && void setLogoFile(e.target.files[0])}
              />
            </div>
          </>
        )}
      </div>
    </>
  )
}

# PhotoBook Studio

Bilder → Word & PDF. **Komplett im Browser** — keine Uploads, keine Server, keine Cloud. Deine Bilder verlassen das Gerät nicht.

## Was es kann

- **Massen-Upload** — Hunderte Bilder per Drag & Drop oder Auswahl. Jedes Bild wird in einem **Web Worker** verkleinert/optimiert, damit die Oberfläche flüssig bleibt (getestet mit 118 Bildern bei ~11 MB Heap).
- **Raster-Layout** — Bilder pro Seite (1–16), Spalten (Auto/1–6), Seitenformat (A4/Letter), Ausrichtung (Hoch/Quer).
- **Bildform** — Hoch, Quer, Quadrat oder Auto; Füllung „Ganz zeigen" (contain) oder „Zuschneiden" (cover).
- **Beschreibungen** — pro Bild, unter dem Bild oder als Overlay; Schriftgröße & Höhe einstellbar.
- **Deckblatt** — Titel, Untertitel, optionales Logo/Bild.
- **Kopfzeile & Seitenzahlen** — Dokumenttitel und Akzentfarbe.
- **Vorlagen** — alle Einstellungen (inkl. Logo) als JSON speichern & wieder laden.
- **Sortieren** — Bilder per Drag & Drop umordnen, drehen, entfernen.
- **Live-Vorschau** — maßstabsgetreue Seiten, identisch zum Export.
- **Export** — echtes **.docx** (Word, Tabellen-Raster) und **.pdf**, direkter Download.

## Starten

```bash
npm install
npm run dev      # Entwicklung → http://localhost:5173
npm run build    # Produktions-Build nach dist/ (statisch hostbar)
npm run preview  # Build lokal ansehen
```

`dist/` ist eine rein statische App — auf jeden Static-Host (oder lokal per `file://` nach kleinem Anpassen der `base`) legbar.

## Architektur

| Bereich | Datei |
|--------|-------|
| Zustand (Store) | `src/state/store.ts` |
| Typen / Vertrag | `src/types.ts` |
| Layout-Engine (mm, geteilt) | `src/utils/layout.ts` |
| Bild-Pipeline + Worker | `src/utils/imagePipeline.ts`, `src/workers/resize.worker.ts` |
| Raster-Helfer (Rotation/Crop) | `src/export/raster.ts` |
| PDF-Export (jsPDF) | `src/export/pdfExport.ts` |
| Word-Export (docx) | `src/export/docxExport.ts` |
| Vorlagen (JSON) | `src/export/presets.ts` |
| UI-Komponenten | `src/components/*` |

Die **Layout-Engine** (`paginate`) ist die einzige Quelle der Wahrheit für die Seitenaufteilung — Vorschau, PDF und Word rendern dadurch identisch. Schwere Bibliotheken (`docx`, `jspdf`) werden erst beim Export per Dynamic Import geladen.

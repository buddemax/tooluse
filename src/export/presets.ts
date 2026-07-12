// Template preset (de)serialization + small file helpers.
import { DEFAULT_SETTINGS, type Settings, type TemplatePreset } from '../types'

export function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error ?? new Error('read failed'))
    reader.readAsDataURL(file)
  })
}

// Settings.cover.logoSrc is already a data URL (see store.setLogoFile), so this
// is a pure, synchronous transform.
export function presetFromSettings(settings: Settings): TemplatePreset {
  const { cover, ...rest } = settings
  return {
    kind: 'photobook-template',
    version: 1,
    settings: {
      ...rest,
      cover: {
        enabled: cover.enabled,
        title: cover.title,
        subtitle: cover.subtitle,
        logoName: cover.logoName,
        logoDataUrl: cover.logoSrc,
      },
    },
  }
}

// Merge an imported preset over a base, validating shape defensively.
export function settingsFromPreset(parsed: unknown, base: Settings): Settings {
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    (parsed as TemplatePreset).kind !== 'photobook-template'
  ) {
    throw new Error('Keine gültige PhotoBook-Vorlage.')
  }
  const p = (parsed as TemplatePreset).settings
  const cover = p.cover ?? DEFAULT_SETTINGS.cover
  return {
    ...base,
    ...p,
    cover: {
      enabled: !!cover.enabled,
      title: cover.title ?? base.cover.title,
      subtitle: cover.subtitle ?? base.cover.subtitle,
      logoName: (cover as { logoName?: string | null }).logoName ?? null,
      logoSrc: (cover as { logoDataUrl?: string | null }).logoDataUrl ?? null,
    },
  }
}

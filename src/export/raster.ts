// Shared bitmap helper used by both exporters: loads an image, applies the
// photo's rotation, optionally center-crops to a target aspect ratio (for the
// 'cover' fit mode), and returns encoded bytes ready for embedding.
import type { Photo } from '../types'

const imageCache = new Map<string, HTMLImageElement>()

export function loadImage(src: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(src)
  if (cached && cached.complete) return Promise.resolve(cached)
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      imageCache.set(src, img)
      resolve(img)
    }
    img.onerror = () => reject(new Error(`Bild konnte nicht geladen werden: ${src}`))
    img.src = src
  })
}

export interface RasterResult {
  dataUrl: string
  arrayBuffer: ArrayBuffer
  width: number
  height: number
  mime: 'image/jpeg' | 'image/png'
}

export interface RasterOptions {
  cropAspect?: number // w/h to center-crop to (cover mode); undefined = no crop
  mime?: 'image/jpeg' | 'image/png'
  quality?: number
  background?: string // fill behind transparent PNG when encoding JPEG
}

function dataUrlToArrayBuffer(dataUrl: string): ArrayBuffer {
  const base64 = dataUrl.split(',')[1] ?? ''
  const bin = atob(base64)
  const len = bin.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i)
  return bytes.buffer
}

// Draws `photo` (with rotation + optional crop) onto a canvas and encodes it.
export async function rasterizePhoto(photo: Photo, opts: RasterOptions = {}): Promise<RasterResult> {
  const img = await loadImage(photo.src)
  const swap = photo.rotation === 90 || photo.rotation === 270
  const srcW = img.naturalWidth
  const srcH = img.naturalHeight
  // Dimensions after rotation.
  const rotW = swap ? srcH : srcW
  const rotH = swap ? srcW : srcH

  // Determine crop window (in rotated space).
  let cropW = rotW
  let cropH = rotH
  if (opts.cropAspect && isFinite(opts.cropAspect) && opts.cropAspect > 0) {
    const targetAspect = opts.cropAspect
    const rotAspect = rotW / rotH
    if (rotAspect > targetAspect) {
      cropW = rotH * targetAspect
      cropH = rotH
    } else {
      cropW = rotW
      cropH = rotW / targetAspect
    }
  }

  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(cropW))
  canvas.height = Math.max(1, Math.round(cropH))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas 2D context nicht verfügbar')

  const mime = opts.mime ?? (photo.mime === 'image/png' ? 'image/png' : 'image/jpeg')
  if (mime === 'image/jpeg') {
    ctx.fillStyle = opts.background ?? '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }

  ctx.save()
  // Move to center of the crop canvas, rotate, then draw the source centered.
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((photo.rotation * Math.PI) / 180)
  // In the rotated frame the source is drawn at its natural size, centered.
  ctx.drawImage(img, -srcW / 2, -srcH / 2, srcW, srcH)
  ctx.restore()

  const quality = opts.quality ?? 0.85
  const dataUrl = canvas.toDataURL(mime, quality)
  return {
    dataUrl,
    arrayBuffer: dataUrlToArrayBuffer(dataUrl),
    width: canvas.width,
    height: canvas.height,
    mime,
  }
}

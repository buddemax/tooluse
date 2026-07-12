/// <reference lib="webworker" />

interface ResizeRequest {
  readonly id: number
  readonly file: File
  readonly maxDim: number
  readonly quality: number
}

interface ResizeSuccess {
  readonly id: number
  readonly ok: true
  readonly blob: Blob
  readonly mime: string
  readonly width: number
  readonly height: number
}

interface ResizeFailure {
  readonly id: number
  readonly ok: false
  readonly error: string
}

type ResizeResponse = ResizeSuccess | ResizeFailure

interface TargetSize {
  readonly width: number
  readonly height: number
}

const PNG_MIME = 'image/png'
const JPEG_MIME = 'image/jpeg'

/**
 * Compute target dimensions so the longest edge is <= maxDim.
 * Never upscales: if the image already fits, native size is kept.
 */
function computeTargetSize(
  width: number,
  height: number,
  maxDim: number,
): TargetSize {
  const longestEdge = Math.max(width, height)

  if (longestEdge <= maxDim || longestEdge === 0) {
    return { width, height }
  }

  const scale = maxDim / longestEdge

  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

function resolveMime(sourceType: string): string {
  return sourceType === PNG_MIME ? PNG_MIME : JPEG_MIME
}

function drawToCanvas(
  bitmap: ImageBitmap,
  size: TargetSize,
  mime: string,
): OffscreenCanvas {
  const canvas = new OffscreenCanvas(size.width, size.height)
  const ctx = canvas.getContext('2d')

  if (!ctx) {
    throw new Error('OffscreenCanvas 2D context nicht verfügbar.')
  }

  // Flatten alpha onto a white background when encoding JPEG.
  if (mime === JPEG_MIME) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, size.width, size.height)
  }

  ctx.drawImage(bitmap, 0, 0, size.width, size.height)

  return canvas
}

async function processRequest(request: ResizeRequest): Promise<ResizeSuccess> {
  const bitmap = await createImageBitmap(request.file, {
    imageOrientation: 'from-image',
  })

  try {
    const size = computeTargetSize(bitmap.width, bitmap.height, request.maxDim)
    const mime = resolveMime(request.file.type)
    const canvas = drawToCanvas(bitmap, size, mime)

    const blob = await canvas.convertToBlob(
      mime === JPEG_MIME
        ? { type: mime, quality: request.quality }
        : { type: mime },
    )

    return {
      id: request.id,
      ok: true,
      blob,
      mime,
      width: size.width,
      height: size.height,
    }
  } finally {
    bitmap.close()
  }
}

function toErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message
  }
  return 'Unbekannter Fehler im Resize-Worker.'
}

self.addEventListener('message', (event: MessageEvent<ResizeRequest>) => {
  const request = event.data

  processRequest(request)
    .then((success) => {
      const message: ResizeResponse = success
      ;(self as DedicatedWorkerGlobalScope).postMessage(message)
    })
    .catch((error: unknown) => {
      const failure: ResizeFailure = {
        id: request.id,
        ok: false,
        error: toErrorMessage(error),
      }
      ;(self as DedicatedWorkerGlobalScope).postMessage(failure)
    })
})

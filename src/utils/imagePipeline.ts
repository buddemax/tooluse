export interface ProcessOptions {
  maxDim: number
  quality: number
}

export interface ProcessedImage {
  blob: Blob
  mime: string
  width: number
  height: number
}

interface WorkerRequest {
  readonly id: number
  readonly file: File
  readonly maxDim: number
  readonly quality: number
}

interface WorkerSuccess {
  readonly id: number
  readonly ok: true
  readonly blob: Blob
  readonly mime: string
  readonly width: number
  readonly height: number
}

interface WorkerFailure {
  readonly id: number
  readonly ok: false
  readonly error: string
}

type WorkerResponse = WorkerSuccess | WorkerFailure

interface PendingRequest {
  readonly resolve: (value: ProcessedImage) => void
  readonly reject: (reason: Error) => void
}

interface TargetSize {
  readonly width: number
  readonly height: number
}

const PNG_MIME = 'image/png'
const JPEG_MIME = 'image/jpeg'

// Module-level shared worker instance and correlation map.
let sharedWorker: Worker | null = null
let workerUnavailable = false
let nextRequestId = 0
const pending = new Map<number, PendingRequest>()

function resolveMime(sourceType: string): string {
  return sourceType === PNG_MIME ? PNG_MIME : JPEG_MIME
}

/**
 * Compute target dimensions so the longest edge is <= maxDim.
 * Never upscales: an image that already fits keeps its native size.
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

function supportsWorkerPipeline(): boolean {
  return (
    typeof Worker !== 'undefined' &&
    typeof OffscreenCanvas !== 'undefined' &&
    typeof createImageBitmap === 'function'
  )
}

function rejectAllPending(reason: Error): void {
  for (const entry of pending.values()) {
    entry.reject(reason)
  }
  pending.clear()
}

function handleWorkerMessage(event: MessageEvent<WorkerResponse>): void {
  const response = event.data
  const entry = pending.get(response.id)

  if (!entry) {
    return
  }

  pending.delete(response.id)

  if (response.ok) {
    entry.resolve({
      blob: response.blob,
      mime: response.mime,
      width: response.width,
      height: response.height,
    })
  } else {
    entry.reject(new Error(response.error))
  }
}

function handleWorkerError(): void {
  // A worker-level error can't be correlated to a single request, so we
  // tear the worker down and reject everything in flight. Callers may retry
  // via the main-thread fallback on the next invocation.
  workerUnavailable = true

  if (sharedWorker) {
    sharedWorker.terminate()
    sharedWorker = null
  }

  rejectAllPending(new Error('Der Bild-Worker ist abgestürzt.'))
}

function getWorker(): Worker {
  if (sharedWorker) {
    return sharedWorker
  }

  const worker = new Worker(
    new URL('../workers/resize.worker.ts', import.meta.url),
    { type: 'module' },
  )

  worker.addEventListener('message', handleWorkerMessage)
  worker.addEventListener('error', handleWorkerError)
  worker.addEventListener('messageerror', handleWorkerError)

  sharedWorker = worker
  return worker
}

function processViaWorker(
  file: File,
  opts: ProcessOptions,
): Promise<ProcessedImage> {
  return new Promise<ProcessedImage>((resolve, reject) => {
    const id = nextRequestId++
    pending.set(id, { resolve, reject })

    const request: WorkerRequest = {
      id,
      file,
      maxDim: opts.maxDim,
      quality: opts.quality,
    }

    try {
      getWorker().postMessage(request)
    } catch (error) {
      pending.delete(id)
      reject(error instanceof Error ? error : new Error(String(error)))
    }
  })
}

async function decodeBitmap(file: File): Promise<ImageBitmap> {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file, { imageOrientation: 'from-image' })
  }
  return decodeViaImgElement(file)
}

function decodeViaImgElement(file: File): Promise<ImageBitmap> {
  return new Promise<ImageBitmap>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()

    img.onload = () => {
      createImageBitmap(img)
        .then((bitmap) => {
          URL.revokeObjectURL(url)
          resolve(bitmap)
        })
        .catch((error: unknown) => {
          URL.revokeObjectURL(url)
          reject(error instanceof Error ? error : new Error(String(error)))
        })
    }

    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Das Bild konnte nicht geladen werden.'))
    }

    img.src = url
  })
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mime: string,
  quality: number,
): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob)
        } else {
          reject(new Error('Das Bild konnte nicht kodiert werden.'))
        }
      },
      mime,
      mime === JPEG_MIME ? quality : undefined,
    )
  })
}

async function processOnMainThread(
  file: File,
  opts: ProcessOptions,
): Promise<ProcessedImage> {
  const bitmap = await decodeBitmap(file)

  try {
    const size = computeTargetSize(bitmap.width, bitmap.height, opts.maxDim)
    const mime = resolveMime(file.type)

    const canvas = document.createElement('canvas')
    canvas.width = size.width
    canvas.height = size.height

    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error('Canvas 2D-Kontext nicht verfügbar.')
    }

    if (mime === JPEG_MIME) {
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, size.width, size.height)
    }

    ctx.drawImage(bitmap, 0, 0, size.width, size.height)

    const blob = await canvasToBlob(canvas, mime, opts.quality)

    return { blob, mime, width: size.width, height: size.height }
  } finally {
    bitmap.close()
  }
}

/**
 * Downscale and re-encode a single image file. Heavy work runs in a shared
 * Web Worker (OffscreenCanvas) so the main thread stays responsive; if the
 * worker path is unavailable or fails, processing falls back to the main
 * thread with a normal <canvas>.
 */
export async function processFile(
  file: File,
  opts: ProcessOptions,
): Promise<ProcessedImage> {
  if (!workerUnavailable && supportsWorkerPipeline()) {
    try {
      return await processViaWorker(file, opts)
    } catch (error) {
      // Fall through to the main-thread path on any worker failure.
      console.error('Bild-Worker fehlgeschlagen, Fallback aktiv:', error)
    }
  }

  try {
    return await processOnMainThread(file, opts)
  } catch (error) {
    console.error('Bildverarbeitung fehlgeschlagen:', error)
    throw new Error(
      `Das Bild "${file.name}" konnte nicht verarbeitet werden.`,
    )
  }
}

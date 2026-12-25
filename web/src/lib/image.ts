export type PreparedPhoto = { photo: Blob; thumb: Blob }

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encode failed'))), 'image/jpeg', quality),
  )

async function load(file: Blob): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if ('createImageBitmap' in window) {
    try {
      // Applies the phone's rotation flag, so portrait photos stay upright.
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() }
    } catch {
      // Fall through to the <img> path.
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => {} }
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function draw(img: Awaited<ReturnType<typeof load>>, maxSide: number, quality: number) {
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(img.width * scale))
  canvas.height = Math.max(1, Math.round(img.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no canvas')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img.source, 0, 0, canvas.width, canvas.height)
  return toBlob(canvas, quality)
}

/**
 * Shrinks a phone photo before upload: a 1600px JPEG for the recipe page and a
 * 640px one for cards and link previews. Throws when the file is not a readable picture.
 */
export async function preparePhoto(file: Blob): Promise<PreparedPhoto> {
  const img = await load(file)
  try {
    if (!img.width || !img.height) throw new Error('empty image')
    let photo = await draw(img, 1600, 0.82)
    // Very detailed pictures can still be heavy; one stronger pass keeps uploads quick on mobile data.
    if (photo.size > 1_500_000) photo = await draw(img, 1600, 0.68)
    let thumb = await draw(img, 640, 0.76)
    if (thumb.size > 300_000) thumb = await draw(img, 560, 0.6)
    return { photo, thumb }
  } finally {
    img.close()
  }
}

export const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })

export function dataUrlToBlob(dataUrl: string): Blob | null {
  const m = /^data:([^;,]+);base64,(.*)$/.exec(dataUrl)
  if (!m) return null
  try {
    const bin = atob(m[2])
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return new Blob([bytes], { type: m[1] })
  } catch {
    return null
  }
}

import { api } from '@/lib/api'
import type { Asset } from '@/shared/types'

export const MAX_UPLOAD_BYTES: Record<string, number> = { image: 15 * 1024 * 1024, video: 95 * 1024 * 1024, font: 5 * 1024 * 1024, document: 20 * 1024 * 1024 }
export const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,image/avif,image/svg+xml,image/x-icon,video/mp4,video/webm,font/woff2,font/woff,font/ttf,font/otf,.woff2,.woff,.ttf,.otf,application/pdf'

function categoryOf(file: File): 'image' | 'video' | 'font' | 'document' | 'other' {
  if (file.type.startsWith('image/')) return 'image'
  if (file.type.startsWith('video/')) return 'video'
  if (/\.(woff2?|ttf|otf)$/i.test(file.name) || file.type.startsWith('font/')) return 'font'
  if (file.type === 'application/pdf') return 'document'
  return 'other'
}

async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return img
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}

async function toWebp(img: HTMLImageElement | HTMLCanvasElement, width: number, quality = 0.85): Promise<Blob> {
  const srcW = img instanceof HTMLImageElement ? img.naturalWidth : img.width
  const srcH = img instanceof HTMLImageElement ? img.naturalHeight : img.height
  const w = Math.min(width, srcW)
  const h = Math.round((srcH / srcW) * w)
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  c.getContext('2d')!.drawImage(img, 0, 0, w, h)
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Image encoding failed'))), 'image/webp', quality))
}

/**
 * Upload a file through the Worker (which validates type, size and SVG safety and writes to R2).
 * Large raster images are resized in the browser first and get a 800px variant for responsive srcset.
 */
export async function uploadAsset(file: File, opts: { workspaceId: string; websiteId: string | null; name?: string }): Promise<Asset> {
  const category = categoryOf(file)
  const limit = MAX_UPLOAD_BYTES[category] ?? 10 * 1024 * 1024
  const form = new FormData()
  let main: Blob = file
  let filename = file.name
  let dims: { width: number; height: number } | null = null
  if (category === 'image' && /^image\/(png|jpeg|webp|avif)$/.test(file.type)) {
    const img = await loadImage(file)
    dims = { width: img.naturalWidth, height: img.naturalHeight }
    if (img.naturalWidth > 2400 || (file.type !== 'image/webp' && file.size > 600 * 1024)) {
      main = await toWebp(img, 2400)
      filename = file.name.replace(/\.[a-z0-9]+$/i, '') + '.webp'
      dims = { width: Math.min(2400, img.naturalWidth), height: Math.round((img.naturalHeight / img.naturalWidth) * Math.min(2400, img.naturalWidth)) }
    }
    if (dims.width > 1000) form.append('variant_800', await toWebp(img, 800, 0.8), 'variant-800.webp')
  }
  if (main.size > limit) throw new Error(`${file.name} is too large (max ${Math.round(limit / 1024 / 1024)} MB for ${category} files)`)
  form.append('file', main, filename)
  form.append('name', opts.name || file.name)
  form.append('workspaceId', opts.workspaceId)
  if (opts.websiteId) form.append('websiteId', opts.websiteId)
  if (dims) form.append('dimensions', JSON.stringify(dims))
  const res = await api<{ asset: Asset }>('/api/assets', { form })
  return res.asset
}

/** Crop an image (by URL) to a rectangle in natural pixels and return a WebP file. */
export async function cropToFile(url: string, rect: { x: number; y: number; w: number; h: number }, name: string): Promise<File> {
  const blob = await fetch(url, { mode: 'cors' }).then((r) => {
    if (!r.ok) throw new Error('Could not load the image to crop')
    return r.blob()
  })
  const img = await loadImage(blob)
  const c = document.createElement('canvas')
  const scale = Math.min(1, 2400 / rect.w)
  c.width = Math.round(rect.w * scale)
  c.height = Math.round(rect.h * scale)
  c.getContext('2d')!.drawImage(img, rect.x, rect.y, rect.w, rect.h, 0, 0, c.width, c.height)
  const out = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Crop failed'))), 'image/webp', 0.88))
  return new File([out], name.replace(/\.[a-z0-9]+$/i, '') + '-cropped.webp', { type: 'image/webp' })
}

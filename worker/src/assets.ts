import type { AuthUser } from './auth'
import { audit, requireRole } from './authz'
import { baseUrl, type Env } from './env'
import { commit, getDoc, SERVER_TIME } from './firestore'
import { HttpError, json, randomId } from './http'
import { deleteMedia, getMedia, putMedia } from './media'

const LIMITS: Record<string, number> = { image: 15 * 1024 * 1024, video: 95 * 1024 * 1024, font: 5 * 1024 * 1024, document: 20 * 1024 * 1024 }

type Sniffed = { mime: string; ext: string; category: 'image' | 'video' | 'font' | 'document' }

/** Identify a file by its leading bytes — never trust the browser-provided MIME type. */
export function sniff(bytes: Uint8Array, filename: string): Sniffed | null {
  const hex = [...bytes.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('')
  const ascii = new TextDecoder('latin1').decode(bytes.slice(0, 16))
  if (hex.startsWith('89504e470d0a1a0a')) return { mime: 'image/png', ext: 'png', category: 'image' }
  if (hex.startsWith('ffd8ff')) return { mime: 'image/jpeg', ext: 'jpg', category: 'image' }
  if (ascii.startsWith('GIF87a') || ascii.startsWith('GIF89a')) return { mime: 'image/gif', ext: 'gif', category: 'image' }
  if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') return { mime: 'image/webp', ext: 'webp', category: 'image' }
  if (ascii.slice(4, 12) === 'ftypavif' || ascii.slice(4, 12) === 'ftypavis') return { mime: 'image/avif', ext: 'avif', category: 'image' }
  if (hex.startsWith('00000100')) return { mime: 'image/x-icon', ext: 'ico', category: 'image' }
  if (ascii.slice(4, 8) === 'ftyp') return { mime: 'video/mp4', ext: 'mp4', category: 'video' }
  if (hex.startsWith('1a45dfa3')) return { mime: 'video/webm', ext: 'webm', category: 'video' }
  if (ascii.startsWith('wOF2')) return { mime: 'font/woff2', ext: 'woff2', category: 'font' }
  if (ascii.startsWith('wOFF')) return { mime: 'font/woff', ext: 'woff', category: 'font' }
  if (hex.startsWith('00010000') || ascii.startsWith('true')) return { mime: 'font/ttf', ext: 'ttf', category: 'font' }
  if (ascii.startsWith('OTTO')) return { mime: 'font/otf', ext: 'otf', category: 'font' }
  if (ascii.startsWith('%PDF-')) return { mime: 'application/pdf', ext: 'pdf', category: 'document' }
  const head = new TextDecoder().decode(bytes.slice(0, 2048)).trimStart().toLowerCase()
  if (/\.svg$/i.test(filename) && (head.startsWith('<svg') || head.startsWith('<?xml') || head.startsWith('<!--'))) return { mime: 'image/svg+xml', ext: 'svg', category: 'image' }
  return null
}

/** Reject SVGs that could execute script or load external content. */
export function svgProblems(svg: string): string[] {
  const s = svg.toLowerCase()
  const problems: string[] = []
  if (!/<svg[\s>]/.test(s)) problems.push('not an SVG document')
  if (/<script[\s>]/.test(s)) problems.push('contains <script>')
  if (/\son[a-z]+\s*=/.test(s)) problems.push('contains event handler attributes')
  if (/javascript:|vbscript:|data:text\/html/.test(s)) problems.push('contains script URLs')
  if (/<(foreignobject|iframe|embed|object|audio|video|handler|listener)[\s>]/.test(s)) problems.push('contains embedded content')
  if (/<!entity|<!doctype/.test(s)) problems.push('contains a DTD/entity declaration')
  if (/(?:xlink:)?href\s*=\s*["']\s*(?!#|data:image\/)/.test(s)) problems.push('references external resources')
  if (/@import|url\(\s*["']?\s*(?!#|data:image\/)/.test(s)) problems.push('loads external styles')
  return problems
}

function safeName(name: string, ext: string) {
  const base = name.replace(/\.[^.]+$/, '').normalize('NFKD').replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'file'
  return `${base}.${ext}`
}

export async function uploadAsset(req: Request, env: Env, user: AuthUser): Promise<Response> {
  const len = Number(req.headers.get('Content-Length') || 0)
  if (len > 100 * 1024 * 1024) throw new HttpError(413, 'File too large (max 95 MB)')
  const form = await req.formData()
  const workspaceId = String(form.get('workspaceId') || '')
  await requireRole(env, user, workspaceId, 'editor')
  const websiteId = String(form.get('websiteId') || '') || null
  if (websiteId) {
    const site = await getDoc(env, `websites/${websiteId}`)
    if (!site || site.workspaceId !== workspaceId) throw new HttpError(400, 'Unknown website for this workspace')
  }
  const file = form.get('file')
  if (!file || typeof file === 'string') throw new HttpError(400, 'No file uploaded')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const kind = sniff(bytes, file.name)
  if (!kind) throw new HttpError(415, 'Unsupported file type. Allowed: PNG, JPG, GIF, WebP, AVIF, ICO, SVG, MP4, WebM, WOFF/WOFF2, TTF, OTF, PDF.')
  if (bytes.length > LIMITS[kind.category]) throw new HttpError(413, `File too large (max ${LIMITS[kind.category] / 1024 / 1024} MB for ${kind.category})`)
  if (kind.mime === 'image/svg+xml') {
    const problems = svgProblems(new TextDecoder().decode(bytes))
    if (problems.length) throw new HttpError(422, `SVG rejected for security: ${problems.join(', ')}. Export a plain SVG without scripts or external links.`)
  }
  const assetId = randomId(12)
  const filename = safeName(String(form.get('name') || file.name), kind.ext)
  const key = `media/${workspaceId}/${assetId}/${filename}`
  await putMedia(env, key, bytes, kind.mime, { workspaceid: workspaceId, uploadedby: user.uid })
  const variants: { width: number; url: string; storageKey: string }[] = []
  const v800 = form.get('variant_800')
  if (v800 && typeof v800 !== 'string' && kind.category === 'image') {
    const vb = new Uint8Array(await v800.arrayBuffer())
    if (sniff(vb, 'v.webp')?.mime === 'image/webp' && vb.length < 5 * 1024 * 1024) {
      const vkey = `media/${workspaceId}/${assetId}/w800.webp`
      await putMedia(env, vkey, vb, 'image/webp')
      variants.push({ width: 800, url: `${baseUrl(env)}/${vkey}`, storageKey: vkey })
    }
  }
  let dimensions: { width: number; height: number } | null = null
  try {
    const d = JSON.parse(String(form.get('dimensions') || 'null'))
    if (d && Number.isFinite(d.width) && Number.isFinite(d.height)) dimensions = { width: Math.round(d.width), height: Math.round(d.height) }
  } catch {
    /* ignore */
  }
  const asset = {
    workspaceId,
    websiteId,
    filename,
    name: String(form.get('name') || file.name).slice(0, 120),
    storageKey: key,
    url: `${baseUrl(env)}/${key}`,
    variants,
    fileType: kind.mime,
    category: kind.category,
    fileSize: bytes.length,
    dimensions,
    createdBy: user.uid,
    createdAt: SERVER_TIME,
  }
  await commit(env, [{ path: `assets/${assetId}`, data: asset, mustNotExist: true }])
  return json({ asset: { ...asset, id: assetId, createdAt: new Date().toISOString() } }, 201)
}

export async function deleteAsset(env: Env, user: AuthUser, assetId: string): Promise<Response> {
  const a = await getDoc(env, `assets/${assetId}`)
  if (!a) throw new HttpError(404, 'Asset not found')
  await requireRole(env, user, a.workspaceId, 'admin')
  const keys = [a.storageKey, ...((a.variants || []) as { storageKey: string }[]).map((v) => v.storageKey)].filter((k) => typeof k === 'string' && k.startsWith(`media/${a.workspaceId}/`))
  await deleteMedia(env, keys)
  await purgeMediaCache(env, keys)
  await commit(env, [{ path: `assets/${assetId}`, delete: true }])
  await audit(env, user, a.workspaceId, 'asset.delete', a.name)
  return json({ ok: true })
}

const mediaCacheUrl = (env: Env, key: string) => `${baseUrl(env)}/${key}`

async function purgeMediaCache(env: Env, keys: string[]) {
  for (const k of keys) await caches.default.delete(new Request(mediaCacheUrl(env, k))).catch(() => false)
}

/** Serve /media/* — from the edge cache when possible, otherwise from Backblaze B2 (or R2). */
export async function serveMedia(req: Request, env: Env, ctx: ExecutionContext, key: string): Promise<Response> {
  if (key.includes('..') || !/^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/[A-Za-z0-9._-]+$/.test(key)) return new Response('Not found', { status: 404, headers: { 'Access-Control-Allow-Origin': '*' } })
  const storageKey = `media/${key}`
  const range = req.headers.get('Range')
  const cacheKey = new Request(mediaCacheUrl(env, storageKey))
  if (!range) {
    const hit = await caches.default.match(cacheKey)
    if (hit) {
      if (req.headers.get('If-None-Match') && req.headers.get('If-None-Match') === hit.headers.get('ETag')) return new Response(null, { status: 304, headers: hit.headers })
      return req.method === 'HEAD' ? new Response(null, { headers: hit.headers }) : hit
    }
  }
  const obj = await getMedia(env, storageKey, range)
  if (!obj) return new Response('Not found', { status: 404, headers: { 'Access-Control-Allow-Origin': '*' } })
  const h = new Headers({
    'Content-Type': obj.contentType,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Access-Control-Allow-Origin': '*',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Accept-Ranges': 'bytes',
  })
  if (obj.etag) h.set('ETag', obj.etag)
  if (obj.contentRange) h.set('Content-Range', obj.contentRange)
  if (obj.size) h.set('Content-Length', String(obj.size))
  if (obj.contentType === 'image/svg+xml') h.set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox")
  if (obj.contentType === 'application/pdf') h.set('Content-Disposition', 'inline')
  if (req.method === 'HEAD') return new Response(null, { status: obj.status, headers: h })
  const res = new Response(obj.body, { status: obj.status, headers: h })
  // Cache full responses at the edge so repeat views don't hit Backblaze (fewer B2 transactions).
  if (obj.status === 200 && obj.size < 100 * 1024 * 1024) ctx.waitUntil(caches.default.put(cacheKey, res.clone()).catch(() => {}))
  return res
}

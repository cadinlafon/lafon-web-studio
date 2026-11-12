import { AwsClient } from 'aws4fetch'
import type { Env } from './env'
import { HttpError } from './http'

/**
 * Media (uploaded images, video, fonts, PDFs) storage.
 * Uses Backblaze B2 through its S3-compatible API when B2 credentials are configured, otherwise
 * falls back to the R2 binding (handy for local development). The B2 bucket stays private:
 * browsers never talk to B2 directly — the Worker signs every request and serves files from
 * /media/*, caching them at the Cloudflare edge.
 */
export type MediaObject = { body: ReadableStream | null; contentType: string; etag: string; size: number; status: number; contentRange?: string | null }

export const b2Configured = (env: Env) => !!(env.B2_KEY_ID && env.B2_APPLICATION_KEY && env.B2_BUCKET && env.B2_ENDPOINT)
export const mediaBackend = (env: Env) => (b2Configured(env) ? 'Backblaze B2' : 'Cloudflare R2')

function r2(env: Env): R2Bucket {
  if (!env.BUCKET) throw new HttpError(503, 'Media storage is not configured: set B2_KEY_ID and B2_APPLICATION_KEY (Backblaze) on the Worker.')
  return env.BUCKET
}

let client: { key: string; aws: AwsClient } | null = null
function b2(env: Env): AwsClient {
  if (!client || client.key !== env.B2_KEY_ID) {
    client = {
      key: env.B2_KEY_ID!,
      aws: new AwsClient({ accessKeyId: env.B2_KEY_ID!, secretAccessKey: env.B2_APPLICATION_KEY!, service: 's3', region: b2Region(env) }),
    }
  }
  return client.aws
}

/** "s3.us-west-004.backblazeb2.com" → "us-west-004" */
export function b2Region(env: Pick<Env, 'B2_ENDPOINT'>): string {
  return /s3\.([a-z0-9-]+)\.backblazeb2\.com/.exec(env.B2_ENDPOINT || '')?.[1] || 'us-west-004'
}

export function b2ObjectUrl(env: Pick<Env, 'B2_ENDPOINT' | 'B2_BUCKET'>, key: string): string {
  const host = (env.B2_ENDPOINT || '').replace(/^https?:\/\//, '').replace(/\/+$/, '')
  return `https://${host}/${env.B2_BUCKET}/${key.split('/').map(encodeURIComponent).join('/')}`
}

export async function putMedia(env: Env, key: string, data: Uint8Array, contentType: string, meta: Record<string, string> = {}): Promise<void> {
  if (!b2Configured(env)) {
    await r2(env).put(key, data, { httpMetadata: { contentType, cacheControl: 'public, max-age=31536000, immutable' }, customMetadata: meta })
    return
  }
  const headers: Record<string, string> = { 'Content-Type': contentType, 'Content-Length': String(data.length), 'Cache-Control': 'public, max-age=31536000, immutable' }
  for (const [k, v] of Object.entries(meta)) headers[`x-amz-meta-${k.toLowerCase()}`] = v.replace(/[^\x20-\x7e]/g, '')
  const res = await b2(env).fetch(b2ObjectUrl(env, key), { method: 'PUT', headers, body: data })
  if (!res.ok) throw new HttpError(502, `Backblaze upload failed (${res.status}): ${(await res.text()).slice(0, 300)}`)
}

export async function deleteMedia(env: Env, keys: string[]): Promise<void> {
  if (!keys.length) return
  if (!b2Configured(env)) {
    await r2(env).delete(keys)
    return
  }
  for (const key of keys) {
    const res = await b2(env).fetch(b2ObjectUrl(env, key), { method: 'DELETE' })
    if (!res.ok && res.status !== 404) throw new HttpError(502, `Backblaze delete failed (${res.status}): ${(await res.text()).slice(0, 300)}`)
  }
}

/** Fetch an object. `range` is passed through so video seeking works. Returns null when missing. */
export async function getMedia(env: Env, key: string, range?: string | null): Promise<MediaObject | null> {
  if (!b2Configured(env)) {
    const obj = await r2(env).get(key)
    if (!obj) return null
    return { body: obj.body, contentType: obj.httpMetadata?.contentType || 'application/octet-stream', etag: obj.httpEtag, size: obj.size, status: 200 }
  }
  const res = await b2(env).fetch(b2ObjectUrl(env, key), { method: 'GET', headers: range ? { Range: range } : {} })
  if (res.status === 404 || res.status === 403) return null
  if (!res.ok && res.status !== 206) throw new HttpError(502, `Backblaze read failed (${res.status})`)
  return {
    body: res.body,
    contentType: res.headers.get('Content-Type') || 'application/octet-stream',
    etag: res.headers.get('ETag') || '',
    size: Number(res.headers.get('Content-Length') || 0),
    status: res.status,
    contentRange: res.headers.get('Content-Range'),
  }
}

/** Lightweight connectivity check for /api/health (lists at most one object). */
export async function checkMedia(env: Env): Promise<{ ok: boolean; error?: string }> {
  if (!b2Configured(env)) return { ok: !!env.BUCKET }
  try {
    const host = (env.B2_ENDPOINT || '').replace(/^https?:\/\//, '')
    const res = await b2(env).fetch(`https://${host}/${env.B2_BUCKET}?list-type=2&max-keys=1`)
    return res.ok ? { ok: true } : { ok: false, error: `${res.status} ${(await res.text()).match(/<Message>([^<]*)/)?.[1] || ''}`.trim() }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

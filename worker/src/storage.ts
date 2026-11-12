import type { Env } from './env'
import { HttpError } from './http'
import type { FormFieldDef } from '../../src/shared/types'

/** R2 layout:
 *   media/{workspaceId}/{assetId}/{file}           uploaded assets (public by URL)
 *   sites/{websiteId}/deploys/{deployId}/...       immutable static output of one deployment
 *   sites/{websiteId}/current.json                 pointer to the live deployment (flipped atomically)
 *   routes/host/{hostname}.json                    custom domain → website
 *   routes/slug/{slug}.json                        default URL slug → website
 */
export type Manifest = {
  websiteId: string
  workspaceId: string
  deploymentId: string
  version: number
  siteName: string
  createdAt: string
  files: string[]
  forms: Record<string, { name: string; fields: FormFieldDef[]; pagePath: string }>
  protected: Record<string, { salt: string; hash: string; iterations: number }>
  redirects: { from: string; to: string; status: 301 | 302 }[]
  analytics: boolean
}

export type Current = { deploymentId: string; version: number; slug: string; publishedAt: string; workspaceId: string }
export type HostRoute = { websiteId: string; primaryHostname?: string | null }

export const deployPrefix = (siteId: string, deployId: string) => `sites/${siteId}/deploys/${deployId}/`

/* ------------------------------------------------------------------ site store (KV or R2) */

export type StoredFile = { body: ReadableStream | string; contentType: string; etag: string }
export interface SiteStore {
  kind: 'Workers KV' | 'Cloudflare R2'
  get(key: string): Promise<StoredFile | null>
  text(key: string): Promise<string | null>
  put(key: string, value: string, contentType: string): Promise<void>
  delete(keys: string[]): Promise<void>
  exists(key: string): Promise<boolean>
  /** Keys under a prefix; with a delimiter, also the distinct "folders" directly below it. */
  list(prefix: string, delimiter?: string): Promise<{ keys: string[]; prefixes: string[] }>
}

async function shortHash(s: string) {
  const d = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s))
  return [...new Uint8Array(d)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Workers KV: free without a card. Values ≤25 MB; reads are cached at the edge (updates reach every location within ~60s). */
export function kvStore(kv: KVNamespace): SiteStore {
  type Meta = { ct?: string; etag?: string }
  return {
    kind: 'Workers KV',
    async get(key) {
      const r = await kv.getWithMetadata<Meta>(key, { type: 'stream' })
      if (r.value === null) return null
      return { body: r.value, contentType: r.metadata?.ct || contentType(key), etag: `"${r.metadata?.etag || 'kv'}"` }
    },
    text: (key) => kv.get(key, 'text'),
    async put(key, value, ct) {
      await kv.put(key, value, { metadata: { ct, etag: await shortHash(value) } satisfies Meta })
    },
    async delete(keys) {
      for (const k of keys) await kv.delete(k)
    },
    async exists(key) {
      return (await kv.get(key, 'stream')) !== null
    },
    async list(prefix, delimiter) {
      const keys: string[] = []
      let cursor: string | undefined
      do {
        const page: KVNamespaceListResult<unknown, string> = await kv.list({ prefix, cursor, limit: 1000 })
        keys.push(...page.keys.map((k) => k.name))
        cursor = page.list_complete ? undefined : page.cursor
      } while (cursor)
      const prefixes = delimiter
        ? [...new Set(keys.map((k) => k.slice(prefix.length)).filter((r) => r.includes(delimiter)).map((r) => prefix + r.slice(0, r.indexOf(delimiter) + delimiter.length)))]
        : []
      return { keys: delimiter ? keys.filter((k) => !k.slice(prefix.length).includes(delimiter)) : keys, prefixes }
    },
  }
}

export function r2Store(bucket: R2Bucket): SiteStore {
  return {
    kind: 'Cloudflare R2',
    async get(key) {
      const o = await bucket.get(key)
      return o ? { body: o.body, contentType: o.httpMetadata?.contentType || contentType(key), etag: o.httpEtag } : null
    },
    async text(key) {
      const o = await bucket.get(key)
      return o ? o.text() : null
    },
    async put(key, value, ct) {
      await bucket.put(key, value, { httpMetadata: { contentType: ct } })
    },
    async delete(keys) {
      for (let i = 0; i < keys.length; i += 1000) await bucket.delete(keys.slice(i, i + 1000))
    },
    async exists(key) {
      return !!(await bucket.head(key))
    },
    async list(prefix, delimiter) {
      const keys: string[] = []
      const prefixes: string[] = []
      let cursor: string | undefined
      do {
        const l = await bucket.list({ prefix, cursor, delimiter, limit: 1000 })
        keys.push(...l.objects.map((o) => o.key))
        prefixes.push(...(l.delimitedPrefixes || []))
        cursor = l.truncated ? l.cursor : undefined
      } while (cursor)
      return { keys, prefixes }
    },
  }
}

export function siteStore(env: Env): SiteStore {
  if (env.SITES) return kvStore(env.SITES)
  if (env.BUCKET) return r2Store(env.BUCKET)
  throw new HttpError(503, 'No published-site storage is bound to the Worker (add the SITES KV namespace in wrangler.toml).')
}

export async function getJson<T>(env: Env, key: string): Promise<T | null> {
  const t = await siteStore(env).text(key)
  if (t === null) return null
  try {
    return JSON.parse(t) as T
  } catch {
    return null
  }
}

export async function putJson(env: Env, key: string, value: unknown) {
  await siteStore(env).put(key, JSON.stringify(value), 'application/json')
}

const manifestCache = new Map<string, Manifest>()
export async function getManifest(env: Env, siteId: string, deployId: string): Promise<Manifest | null> {
  const k = `${siteId}/${deployId}`
  const hit = manifestCache.get(k)
  if (hit) return hit
  const m = await getJson<Manifest>(env, `${deployPrefix(siteId, deployId)}_lps/manifest.json`)
  if (m) {
    if (manifestCache.size > 200) manifestCache.clear()
    manifestCache.set(k, m)
  }
  return m
}

const currentCache = new Map<string, { v: Current | null; at: number }>()
/** Live-deployment pointer, cached for a few seconds per isolate. */
export async function getCurrent(env: Env, siteId: string, fresh = false): Promise<Current | null> {
  const hit = currentCache.get(siteId)
  if (!fresh && hit && Date.now() - hit.at < 5000) return hit.v
  const v = await getJson<Current>(env, `sites/${siteId}/current.json`)
  currentCache.set(siteId, { v, at: Date.now() })
  return v
}
export function invalidateCurrent(siteId: string) {
  currentCache.delete(siteId)
}

export async function deletePrefix(env: Env, prefix: string) {
  const store = siteStore(env)
  const { keys } = await store.list(prefix)
  if (keys.length) await store.delete(keys)
}

export function contentType(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase()
  return (
    {
      html: 'text/html; charset=utf-8',
      xml: 'application/xml; charset=utf-8',
      txt: 'text/plain; charset=utf-8',
      json: 'application/json',
      css: 'text/css; charset=utf-8',
      js: 'text/javascript; charset=utf-8',
    } as Record<string, string>
  )[ext || ''] || 'application/octet-stream'
}

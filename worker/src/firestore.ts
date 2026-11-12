/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Env } from './env'
import { b64url, HttpError } from './http'

/**
 * Minimal Firestore REST client for the Worker, authenticated as a service account
 * (bypasses security rules — every caller must authorize first) or as the emulator owner.
 */

type FsValue = Record<string, any>
export type Doc = Record<string, any> & { id: string }

let tokenCache: { token: string; expires: number } | null = null

function pemToDer(pem: string): ArrayBuffer {
  const b64 = pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out.buffer
}

async function accessToken(env: Env): Promise<string> {
  if (env.FIRESTORE_EMULATOR_HOST) return 'owner'
  if (tokenCache && tokenCache.expires > Date.now() + 60_000) return tokenCache.token
  if (!env.FIREBASE_SERVICE_ACCOUNT) throw new HttpError(503, 'FIREBASE_SERVICE_ACCOUNT secret is not configured on the Worker')
  const sa = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT) as { client_email: string; private_key: string }
  const now = Math.floor(Date.now() / 1000)
  const enc = (o: object) => b64url(new TextEncoder().encode(JSON.stringify(o)))
  const unsigned = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`
  const key = await crypto.subtle.importKey('pkcs8', pemToDer(sa.private_key), { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const sig = b64url(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned))))
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${unsigned}.${sig}`,
  })
  if (!res.ok) throw new HttpError(503, `Google token exchange failed: ${await res.text()}`)
  const body = (await res.json()) as { access_token: string; expires_in: number }
  tokenCache = { token: body.access_token, expires: Date.now() + body.expires_in * 1000 }
  return body.access_token
}

function root(env: Env) {
  const host = env.FIRESTORE_EMULATOR_HOST ? `http://${env.FIRESTORE_EMULATOR_HOST}` : 'https://firestore.googleapis.com'
  return `${host}/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`
}
export const docName = (env: Env, path: string) => `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${path}`

async function call(env: Env, url: string, init: RequestInit = {}): Promise<any> {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${await accessToken(env)}`, 'Content-Type': 'application/json', ...(init.headers || {}) } })
  if (res.status === 404) return null
  const text = await res.text()
  const body = text ? JSON.parse(text) : {}
  if (!res.ok) {
    const msg = body?.error?.message || body?.[0]?.error?.message || res.statusText
    const status = body?.error?.status || ''
    if (status === 'ALREADY_EXISTS') throw new HttpError(409, msg, 'already_exists')
    if (status === 'FAILED_PRECONDITION' && /index/i.test(msg)) throw new HttpError(500, `Firestore index required: ${msg}`, 'index_required')
    throw new HttpError(502, `Firestore error: ${msg}`)
  }
  return body
}

/* ---------------------------------------------------------- value encoding */

export const SERVER_TIME = Symbol('serverTime')

export function encode(v: any): FsValue {
  if (v === null || v === undefined) return { nullValue: null }
  if (v instanceof Date) return { timestampValue: v.toISOString() }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  if (typeof v === 'string') return { stringValue: v }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } }
  if (typeof v === 'object') return { mapValue: { fields: encodeFields(v) } }
  return { stringValue: String(v) }
}

export function encodeFields(o: Record<string, any>): Record<string, FsValue> {
  const out: Record<string, FsValue> = {}
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== SERVER_TIME) out[k] = encode(v)
  return out
}

export function decode(v: FsValue): any {
  if ('nullValue' in v) return null
  if ('booleanValue' in v) return v.booleanValue
  if ('integerValue' in v) return Number(v.integerValue)
  if ('doubleValue' in v) return v.doubleValue
  if ('stringValue' in v) return v.stringValue
  if ('timestampValue' in v) return { _ts: v.timestampValue, toMillis: () => Date.parse(v.timestampValue) }
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decode)
  if ('mapValue' in v) return decodeFields(v.mapValue.fields || {})
  if ('referenceValue' in v) return v.referenceValue
  return null
}

function decodeFields(f: Record<string, FsValue>): Record<string, any> {
  const out: Record<string, any> = {}
  for (const [k, v] of Object.entries(f)) out[k] = decode(v)
  return out
}

function toDoc(raw: any): Doc {
  const id = String(raw.name).split('/').pop()!
  return { id, ...decodeFields(raw.fields || {}) }
}

/** Quote a field path segment for update masks / transforms. */
export function fieldPath(...segments: string[]): string {
  return segments.map((s) => (/^[a-zA-Z_][a-zA-Z_0-9]*$/.test(s) ? s : '`' + s.replace(/\\/g, '\\\\').replace(/`/g, '\\`') + '`')).join('.')
}

/* ---------------------------------------------------------- operations */

export async function getDoc(env: Env, path: string): Promise<Doc | null> {
  const raw = await call(env, `${root(env)}/${path}`)
  return raw ? toDoc(raw) : null
}

/** Create a document; fails with 409 when the id already exists. */
export async function createDoc(env: Env, collection: string, id: string, data: Record<string, any>): Promise<void> {
  await commit(env, [{ path: `${collection}/${id}`, data, mustNotExist: true }])
}

export async function setDoc(env: Env, path: string, data: Record<string, any>): Promise<void> {
  await commit(env, [{ path, data, replace: true }])
}

export async function updateDoc(env: Env, path: string, data: Record<string, any>, opts: { mustExist?: boolean } = {}): Promise<void> {
  await commit(env, [{ path, data, mustExist: opts.mustExist ?? true }])
}

export async function deleteDoc(env: Env, path: string): Promise<void> {
  await commit(env, [{ path, delete: true }])
}

export type Write = {
  path: string
  data?: Record<string, any>
  /** Replace the whole document instead of merging the given top-level fields. */
  replace?: boolean
  delete?: boolean
  mustExist?: boolean
  mustNotExist?: boolean
  increments?: Record<string, number>
}

/** Atomic multi-document write. Top-level keys in `data` are merged; SERVER_TIME values become server timestamps. */
export async function commit(env: Env, writes: Write[]): Promise<void> {
  const body = {
    writes: writes.map((w) => {
      const name = docName(env, w.path)
      if (w.delete) return { delete: name }
      const data = w.data || {}
      const out: any = { update: { name, fields: encodeFields(data) } }
      if (!w.replace) out.updateMask = { fieldPaths: Object.keys(data).filter((k) => data[k] !== SERVER_TIME && data[k] !== undefined).map((k) => fieldPath(k)) }
      const transforms: any[] = Object.keys(data)
        .filter((k) => data[k] === SERVER_TIME)
        .map((k) => ({ fieldPath: fieldPath(k), setToServerValue: 'REQUEST_TIME' }))
      for (const [k, n] of Object.entries(w.increments || {})) transforms.push({ fieldPath: k, increment: { integerValue: String(n) } })
      if (transforms.length) out.updateTransforms = transforms
      if (w.mustExist) out.currentDocument = { exists: true }
      if (w.mustNotExist) out.currentDocument = { exists: false }
      return out
    }),
  }
  for (let i = 0; i < body.writes.length; i += 450) {
    await call(env, `${root(env)}:commit`, { method: 'POST', body: JSON.stringify({ writes: body.writes.slice(i, i + 450) }) })
  }
}

type Filter = [field: string, op: 'EQUAL' | 'GREATER_THAN_OR_EQUAL' | 'LESS_THAN' | 'IN', value: any]

export async function query(env: Env, collection: string, filters: Filter[], opts: { limit?: number; orderBy?: [string, 'ASCENDING' | 'DESCENDING'] } = {}): Promise<Doc[]> {
  const where = filters.length
    ? {
        compositeFilter: {
          op: 'AND',
          filters: filters.map(([field, op, value]) => ({ fieldFilter: { field: { fieldPath: field }, op, value: encode(value) } })),
        },
      }
    : undefined
  const structuredQuery: any = { from: [{ collectionId: collection }], where }
  if (opts.limit) structuredQuery.limit = opts.limit
  if (opts.orderBy) structuredQuery.orderBy = [{ field: { fieldPath: opts.orderBy[0] }, direction: opts.orderBy[1] }]
  const rows = (await call(env, `${root(env)}:runQuery`, { method: 'POST', body: JSON.stringify({ structuredQuery }) })) as any[]
  return (rows || []).filter((r) => r.document).map((r) => toDoc(r.document))
}

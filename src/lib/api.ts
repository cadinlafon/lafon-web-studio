import { auth } from './firebase'

/** Base URL of the LaFon Page Studio Worker (publishing, uploads, domains, forms, analytics). */
export const API_URL = (import.meta.env.VITE_API_URL || 'http://127.0.0.1:8787').replace(/\/+$/, '')

export class ApiError extends Error {
  status: number
  code?: string
  details?: unknown
  constructor(message: string, status: number, code?: string, details?: unknown) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

async function authHeader(): Promise<Record<string, string>> {
  const user = auth.currentUser
  if (!user) throw new ApiError('You are signed out.', 401)
  return { Authorization: `Bearer ${await user.getIdToken()}` }
}

export async function api<T = unknown>(path: string, init: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: init.method || (init.body || init.form ? 'POST' : 'GET'),
      headers: { ...(await authHeader()), ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
      body: init.form ? init.form : init.body ? JSON.stringify(init.body) : undefined,
    })
  } catch {
    throw new ApiError(`Can't reach the Page Studio API at ${API_URL}. Is the Worker running and VITE_API_URL set?`, 0, 'network')
  }
  const text = await res.text()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let json: any = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    /* non-JSON */
  }
  if (!res.ok) throw new ApiError(json?.error || text || res.statusText, res.status, json?.code, json?.details)
  return json as T
}

export async function apiBlob(path: string): Promise<Blob> {
  const res = await fetch(`${API_URL}${path}`, { headers: await authHeader() })
  if (!res.ok) {
    const t = await res.text()
    let msg = t
    try {
      msg = JSON.parse(t).error
    } catch {
      /* ignore */
    }
    throw new ApiError(msg || res.statusText, res.status)
  }
  return res.blob()
}

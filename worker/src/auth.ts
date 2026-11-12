import type { Env } from './env'
import { b64urlDecode, HttpError } from './http'

export type AuthUser = { uid: string; email: string; emailVerified: boolean; name?: string }

type Jwk = JsonWebKey & { kid: string }
let jwkCache: { keys: Jwk[]; expires: number } | null = null

async function googleKeys(): Promise<Jwk[]> {
  if (jwkCache && jwkCache.expires > Date.now()) return jwkCache.keys
  const res = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com')
  if (!res.ok) throw new HttpError(503, 'Could not fetch Firebase signing keys')
  const body = (await res.json()) as { keys: Jwk[] }
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get('Cache-Control') || '')?.[1] || 3600)
  jwkCache = { keys: body.keys, expires: Date.now() + maxAge * 1000 }
  return body.keys
}

function decodePart<T>(part: string): T {
  return JSON.parse(new TextDecoder().decode(b64urlDecode(part))) as T
}

/** Verify a Firebase Auth ID token (RS256, issued for this project). */
export async function verifyIdToken(token: string, env: Env): Promise<AuthUser> {
  const parts = token.split('.')
  if (parts.length !== 3) throw new HttpError(401, 'Malformed token')
  const header = decodePart<{ alg: string; kid?: string }>(parts[0])
  const payload = decodePart<Record<string, unknown>>(parts[1])
  const now = Math.floor(Date.now() / 1000)
  const project = env.FIREBASE_PROJECT_ID

  if (header.alg === 'none') {
    // The Auth emulator issues unsigned tokens. Only ever accepted when explicitly running against emulators.
    if (env.AUTH_EMULATOR !== 'true' || !env.FIRESTORE_EMULATOR_HOST) throw new HttpError(401, 'Unsigned token rejected')
  } else {
    if (header.alg !== 'RS256' || !header.kid) throw new HttpError(401, 'Unsupported token')
    const jwk = (await googleKeys()).find((k) => k.kid === header.kid)
    if (!jwk) throw new HttpError(401, 'Unknown signing key')
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlDecode(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`))
    if (!ok) throw new HttpError(401, 'Invalid token signature')
  }
  if (payload.aud !== project || payload.iss !== `https://securetoken.google.com/${project}`) throw new HttpError(401, 'Token is for a different project')
  if (typeof payload.exp !== 'number' || payload.exp < now - 30) throw new HttpError(401, 'Session expired — sign in again')
  if (typeof payload.iat !== 'number' || payload.iat > now + 300) throw new HttpError(401, 'Invalid token time')
  const uid = String(payload.sub || payload.user_id || '')
  if (!uid) throw new HttpError(401, 'Invalid token subject')
  return { uid, email: String(payload.email || '').toLowerCase(), emailVerified: payload.email_verified === true, name: payload.name as string | undefined }
}

export async function requireUser(req: Request, env: Env): Promise<AuthUser> {
  const h = req.headers.get('Authorization') || ''
  const m = /^Bearer\s+(.+)$/i.exec(h)
  if (!m) throw new HttpError(401, 'Sign in required')
  const user = await verifyIdToken(m[1], env)
  if (!user.emailVerified) throw new HttpError(403, 'Verify your email address first')
  return user
}

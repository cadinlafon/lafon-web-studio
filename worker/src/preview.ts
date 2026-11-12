import type { AuthUser } from './auth'
import { loadWebsiteFor } from './authz'
import { baseUrl, type Env } from './env'
import { commit, getDoc, query, SERVER_TIME } from './firestore'
import { b64url, HttpError, json, readJson } from './http'
import { buildSite, loadPages } from './publish'

/**
 * Draft preview links. The token is 32 random bytes and is the Firestore document id; the
 * previewTokens collection is closed to clients by security rules, so only this Worker can read it.
 */
export async function createToken(req: Request, env: Env, user: AuthUser, websiteId: string): Promise<Response> {
  const { site } = await loadWebsiteFor(env, user, websiteId, 'editor')
  const { hours } = await readJson<{ hours?: number }>(req)
  const h = Math.min(24 * 30, Math.max(1, Number(hours) || 72))
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)))
  const expiresAt = new Date(Date.now() + h * 3600_000)
  await commit(env, [{ path: `previewTokens/${token}`, mustNotExist: true, data: { websiteId: site.id, workspaceId: site.workspaceId, createdBy: user.uid, expiresAt, createdAt: SERVER_TIME } }])
  return json({ id: token, websiteId: site.id, url: `${baseUrl(env)}/p/${token}/`, expiresAt: expiresAt.toISOString(), createdAt: new Date().toISOString() }, 201)
}

export async function listTokens(env: Env, user: AuthUser, websiteId: string): Promise<Response> {
  const { site } = await loadWebsiteFor(env, user, websiteId, 'viewer')
  const rows = await query(env, 'previewTokens', [['workspaceId', 'EQUAL', site.workspaceId], ['websiteId', 'EQUAL', site.id]])
  const now = Date.now()
  const tokens = rows
    .filter((r) => r.expiresAt?.toMillis?.() > now)
    .map((r) => ({ id: r.id, websiteId: r.websiteId, url: `${baseUrl(env)}/p/${r.id}/`, expiresAt: new Date(r.expiresAt.toMillis()).toISOString(), createdAt: r.createdAt?._ts || '' }))
  return json({ tokens })
}

export async function revokeToken(env: Env, user: AuthUser, websiteId: string, token: string): Promise<Response> {
  const { site } = await loadWebsiteFor(env, user, websiteId, 'editor')
  const t = await getDoc(env, `previewTokens/${token}`)
  if (!t || t.websiteId !== site.id) throw new HttpError(404, 'Preview link not found')
  await commit(env, [{ path: `previewTokens/${token}`, delete: true }])
  return json({ ok: true })
}

/** Serve /p/{token}/... by rendering the latest saved draft on the fly. */
export async function servePreview(env: Env, token: string, path: string): Promise<Response> {
  const noindex = { 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' }
  if (!/^[A-Za-z0-9_-]{40,50}$/.test(token)) return new Response('Preview link not found', { status: 404, headers: noindex })
  const t = await getDoc(env, `previewTokens/${token}`)
  if (!t || !(t.expiresAt?.toMillis?.() > Date.now())) return new Response('This preview link has expired or was revoked.', { status: 410, headers: noindex })
  const site = await getDoc(env, `websites/${t.websiteId}`)
  if (!site || site.workspaceId !== t.workspaceId) return new Response('Website not found', { status: 404, headers: noindex })
  const pages = await loadPages(env, site)
  const built = await buildSite(env, site as never, pages.map((p) => ({ ...p, protection: null })), `${baseUrl(env)}/p/${token}`, 'preview')
  if (!path.endsWith('/') && !/\.[a-z]+$/.test(path)) return Response.redirect(`${baseUrl(env)}/p/${token}${path}/`, 301)
  const file = path === '/' ? 'index.html' : path.endsWith('/') ? `${path.slice(1)}index.html` : path.slice(1)
  const body = built.files.get(file)
  const ctype = file.endsWith('.xml') ? 'application/xml' : file.endsWith('.txt') ? 'text/plain' : 'text/html; charset=utf-8'
  if (body === undefined) return new Response(built.files.get('404.html') || 'Not found', { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', ...noindex } })
  return new Response(body, { headers: { 'Content-Type': ctype, ...noindex } })
}

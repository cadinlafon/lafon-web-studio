import type { Env } from './env'
import { commit, fieldPath, SERVER_TIME } from './firestore'
import { b64urlDecode, escapeHtml, hmac, sha256Hex, timingSafeEqual } from './http'
import { deployPrefix, getCurrent, getJson, getManifest, siteStore, type HostRoute, type Manifest } from './storage'
import { handleFormSubmit } from './forms'

export type SiteContext = { websiteId: string; siteRoot: string; path: string; host: string; primaryHostname?: string | null }

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  'Content-Security-Policy': "frame-ancestors 'self'; base-uri 'self'; object-src 'none'",
}

function headers(type: string, extra: Record<string, string> = {}, https = true): Headers {
  const h = new Headers({ 'Content-Type': type, ...SECURITY_HEADERS, ...extra })
  if (https) h.set('Strict-Transport-Security', 'max-age=31536000')
  return h
}

/** Work out which published website a request is for: a connected custom domain, or /s/{slug}/ on the base host. */
export async function resolveSite(env: Env, url: URL): Promise<SiteContext | Response | null> {
  const host = url.host.toLowerCase()
  const route = await getJson<HostRoute>(env, `routes/host/${url.hostname.toLowerCase()}.json`)
  if (route) return { websiteId: route.websiteId, siteRoot: '/', path: url.pathname, host, primaryHostname: route.primaryHostname }
  const m = /^\/s\/([a-z0-9][a-z0-9-]{0,79})(\/.*)?$/.exec(url.pathname)
  if (m) {
    if (!m[2]) return Response.redirect(`${url.origin}/s/${m[1]}/${url.search}`, 301)
    const slug = await getJson<{ websiteId: string }>(env, `routes/slug/${m[1]}.json`)
    if (!slug) return null
    return { websiteId: slug.websiteId, siteRoot: `/s/${m[1]}/`, path: m[2], host }
  }
  return null
}

function normalize(p: string) {
  const s = decodeURIComponent(p).replace(/\/{2,}/g, '/')
  return s.endsWith('/') || s.includes('.') ? s : `${s}/`
}

export async function serveSite(req: Request, env: Env, ctx: ExecutionContext, site: SiteContext): Promise<Response> {
  const url = new URL(req.url)
  const https = url.protocol === 'https:'
  // Redirect secondary custom domains to the primary one (keeps SEO signals on one hostname).
  if (site.primaryHostname && site.siteRoot === '/' && url.hostname !== site.primaryHostname && req.method === 'GET') {
    return Response.redirect(`https://${site.primaryHostname}${url.pathname}${url.search}`, 301)
  }
  const current = await getCurrent(env, site.websiteId)
  if (!current) return notPublished(https)
  const manifest = await getManifest(env, site.websiteId, current.deploymentId)
  if (!manifest) return notPublished(https)
  const prefix = deployPrefix(site.websiteId, current.deploymentId)

  if (site.path.startsWith('/_forms/')) return handleFormSubmit(req, env, ctx, site, manifest)
  if (req.method !== 'GET' && req.method !== 'HEAD' && !(req.method === 'POST' && manifest.protected[normalize(site.path)])) return new Response('Method not allowed', { status: 405 })

  // Redirects configured in website settings.
  const reqPath = normalize(site.path)
  for (const r of manifest.redirects) {
    if (normalize(r.from) === reqPath) {
      const to = /^https?:\/\//.test(r.to) ? r.to : `${site.siteRoot.replace(/\/$/, '')}${r.to.startsWith('/') ? r.to : `/${r.to}`}`
      return new Response(null, { status: r.status === 302 ? 302 : 301, headers: { Location: to } })
    }
  }

  // Map the URL to a file in the deployment.
  let file: string
  if (site.path === '/' || site.path === '') file = 'index.html'
  else if (site.path.endsWith('/')) file = `${decodeURIComponent(site.path.slice(1))}index.html`
  else if (/\.[a-z0-9]+$/i.test(site.path)) file = decodeURIComponent(site.path.slice(1))
  else return Response.redirect(`${url.origin}${site.siteRoot.replace(/\/$/, '')}${site.path}/${url.search}`, 301)
  if (file.includes('..') || file.startsWith('_lps/') || file.startsWith('_protected/')) return notFound(env, prefix, site, manifest, https)

  const protection = manifest.protected[reqPath]
  if (protection) {
    const ok = await checkPasswordCookie(req, env, site, reqPath)
    if (!ok) {
      if (req.method === 'POST') return handlePasswordPost(req, env, site, reqPath, protection, https)
      return passwordPage(manifest.siteName, false, https)
    }
    file = `_protected/${file}`
  }

  const obj = await siteStore(env).get(prefix + file)
  if (!obj) return notFound(env, prefix, site, manifest, https)
  const isHtml = file.endsWith('.html')
  if (isHtml && manifest.analytics && req.method === 'GET') ctx.waitUntil(recordView(req, env, manifest, reqPath).catch((e) => console.warn('analytics', e)))
  return new Response(req.method === 'HEAD' ? null : obj.body, {
    headers: headers(obj.contentType, {
      'Cache-Control': protection ? 'private, no-store' : isHtml ? 'public, max-age=0, must-revalidate' : 'public, max-age=300',
      ETag: obj.etag,
    }, https),
  })
}

async function notFound(env: Env, prefix: string, site: SiteContext, manifest: Manifest, https: boolean) {
  let html = (await siteStore(env).text(`${prefix}404.html`)) ?? `<!doctype html><title>Not found</title><h1>Page not found</h1>`
  // The 404 page is served at arbitrary URLs; anchor its relative links at the site root.
  html = html.replace('<head>', `<head><base href="${escapeHtml(site.siteRoot)}">`)
  void manifest
  return new Response(html, { status: 404, headers: headers('text/html; charset=utf-8', { 'Cache-Control': 'no-store' }, https) })
}

function notPublished(https: boolean) {
  return new Response('<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>Not published</title><body style="font-family:system-ui;display:grid;place-items:center;min-height:90vh;color:#444"><p>This website is not published right now.</p></body>', {
    status: 404,
    headers: headers('text/html; charset=utf-8', { 'Cache-Control': 'no-store' }, https),
  })
}

/* --------------------------------------------------------------- password-protected pages */

const cookieName = async (site: SiteContext, path: string) => `lps_pw_${(await sha256Hex(`${site.websiteId}|${path}`)).slice(0, 12)}`

async function checkPasswordCookie(req: Request, env: Env, site: SiteContext, path: string): Promise<boolean> {
  if (!env.SESSION_SECRET) return false
  const name = await cookieName(site, path)
  const raw = (req.headers.get('Cookie') || '').split(/;\s*/).find((c) => c.startsWith(`${name}=`))
  if (!raw) return false
  const [exp, sig] = raw.slice(name.length + 1).split('.')
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false
  const expected = await hmac(env.SESSION_SECRET, `${site.websiteId}|${path}|${exp}`)
  return timingSafeEqual(sig, expected)
}

async function handlePasswordPost(req: Request, env: Env, site: SiteContext, path: string, p: Manifest['protected'][string], https: boolean): Promise<Response> {
  const ip = req.headers.get('CF-Connecting-IP') || 'local'
  if (env.PASSWORD_LIMITER) {
    const { success } = await env.PASSWORD_LIMITER.limit({ key: `${ip}|${site.websiteId}` })
    if (!success) return new Response('Too many attempts. Wait a minute and try again.', { status: 429, headers: headers('text/plain; charset=utf-8', {}, https) })
  }
  if (!env.SESSION_SECRET) return new Response('Password pages are not configured on this server (SESSION_SECRET missing).', { status: 503 })
  const form = await req.formData().catch(() => null)
  const password = String(form?.get('password') || '').slice(0, 200)
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: b64Decode(p.salt), iterations: Math.min(100_000, p.iterations) }, key, 256)
  const actual = btoa(String.fromCharCode(...new Uint8Array(bits)))
  if (!timingSafeEqual(actual, p.hash)) return passwordPage('', true, https)
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600
  const sig = await hmac(env.SESSION_SECRET, `${site.websiteId}|${path}|${exp}`)
  const cookiePath = `${site.siteRoot.replace(/\/$/, '')}${path}`
  return new Response(null, {
    status: 303,
    headers: { Location: cookiePath, 'Set-Cookie': `${await cookieName(site, path)}=${exp}.${sig}; Path=${cookiePath}; Max-Age=${12 * 3600}; HttpOnly; SameSite=Lax${https ? '; Secure' : ''}`, 'Cache-Control': 'no-store' },
  })
}

function b64Decode(s: string): Uint8Array {
  try {
    const bin = atob(s)
    return Uint8Array.from(bin, (c) => c.charCodeAt(0))
  } catch {
    return b64urlDecode(s)
  }
}

function passwordPage(siteName: string, wrong: boolean, https: boolean) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Password required</title>
<style>body{font-family:system-ui,sans-serif;background:#f6f6f8;display:grid;place-items:center;min-height:100vh;margin:0;color:#111}form{background:#fff;padding:32px;border-radius:16px;box-shadow:0 10px 40px rgba(0,0,0,.08);width:min(360px,90vw)}h1{font-size:20px;margin:0 0 6px}p{color:#666;margin:0 0 18px;font-size:14px}label{font-size:13px;font-weight:600}input{width:100%;box-sizing:border-box;font:inherit;padding:11px 12px;border:1px solid #ddd;border-radius:10px;margin:6px 0 14px}button{width:100%;font:inherit;font-weight:600;padding:11px;border:0;border-radius:10px;background:#111;color:#fff;cursor:pointer}.e{color:#b91c1c}</style></head>
<body><form method="post"><h1>This page is protected</h1><p>${siteName ? `${escapeHtml(siteName)} · ` : ''}Enter the password to continue.</p>${wrong ? '<p class="e" role="alert">That password is not correct.</p>' : ''}<label for="pw">Password</label><input id="pw" name="password" type="password" autocomplete="current-password" required autofocus><button type="submit">Continue</button></form></body></html>`
  return new Response(html, { status: wrong ? 401 : 401, headers: headers('text/html; charset=utf-8', { 'Cache-Control': 'no-store' }, https) })
}

/* --------------------------------------------------------------- analytics (no cookies, no stored IPs) */

const BOT_RE = /bot|crawl|spider|slurp|facebookexternalhit|preview|monitor|curl|wget|python-requests|headless|lighthouse/i

export function encodeKey(k: string): string {
  return encodeURIComponent(k.slice(0, 120)).replace(/[.~*'()!-]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase()).replace(/%/g, '~')
}

function deviceOf(ua: string): string {
  if (/iPad|Tablet|Nexus 7|Nexus 10|SM-T|Kindle|Silk/i.test(ua)) return 'tablet'
  if (/Mobi|iPhone|Android/i.test(ua)) return 'mobile'
  return 'desktop'
}

async function recordView(req: Request, env: Env, manifest: Manifest, path: string) {
  const ua = req.headers.get('User-Agent') || ''
  if (!ua || BOT_RE.test(ua) || req.headers.get('Purpose') === 'prefetch' || req.headers.get('Sec-Purpose')?.includes('prefetch')) return
  const date = new Date().toISOString().slice(0, 10)
  const ip = req.headers.get('CF-Connecting-IP') || ''
  // Daily-rotating, salted hash — the raw IP/UA is never stored.
  const visitor = (await sha256Hex(`${env.SESSION_SECRET || 'lps'}|${date}|${manifest.websiteId}|${ip}|${ua}`)).slice(0, 24)
  const cache = caches.default
  const seenKey = new Request(`https://lps-uniq.invalid/${manifest.websiteId}/${date}/${visitor}`)
  const seen = await cache.match(seenKey)
  if (!seen) await cache.put(seenKey, new Response('1', { headers: { 'Cache-Control': 'max-age=86400' } }))
  let ref = 'Direct'
  try {
    const r = req.headers.get('Referer')
    if (r) {
      const h = new URL(r).hostname.replace(/^www\./, '')
      if (h && h !== new URL(req.url).hostname.replace(/^www\./, '')) ref = h
    }
  } catch {
    /* ignore */
  }
  const increments: Record<string, number> = {
    views: 1,
    [fieldPath('pages', encodeKey(path))]: 1,
    [fieldPath('devices', deviceOf(ua))]: 1,
  }
  if (ref !== 'Direct' || !seen) increments[fieldPath('referrers', encodeKey(ref))] = 1
  if (!seen) increments.visitors = 1
  await commit(env, [{ path: `analyticsDaily/${manifest.websiteId}_${date}`, data: { workspaceId: manifest.workspaceId, websiteId: manifest.websiteId, date, updatedAt: SERVER_TIME }, increments }])
}

export function landingPage(): Response {
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>LaFon Page Studio</title><body style="font-family:system-ui;display:grid;place-items:center;min-height:90vh;color:#444"><p>Nothing is published at this address.</p></body>`, {
    status: 404,
    headers: headers('text/html; charset=utf-8', { 'Cache-Control': 'no-store' }),
  })
}

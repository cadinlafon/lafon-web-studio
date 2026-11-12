import { aiChat, listModels } from './ai'
import { getIntegrations, mailchimpLists, saveIntegrations, testIntegration } from './integrations'
import { requireUser } from './auth'
import { deleteAsset, serveMedia, uploadAsset } from './assets'
import { cfConfigured, checkCloudflare } from './cloudflare'
import { checkMedia, mediaBackend } from './media'
import { createDomain, createDomainZone, getDomainDetail, inspect, patchDomain, removeDomain, verifyDomain } from './domains'
import { baseUrl, isEmulator, VERSION, type Env } from './env'
import { corsHeaders, HttpError, json, readJson, withCors } from './http'
import { query } from './firestore'
import { createToken, listTokens, revokeToken, servePreview } from './preview'
import { exportZip, publish, rollback, unpublish } from './publish'
import { landingPage, resolveSite, serveSite } from './serve'
import { siteStore } from './storage'

async function api(req: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  const p = url.pathname
  const m = req.method
  if (p === '/api/health') {
    const media = await checkMedia(env)
    return json({
      mediaStorage: { backend: mediaBackend(env), ok: media.ok, error: media.error },
      ok: true,
      version: VERSION,
      emulator: isEmulator(env),
      sitesBaseUrl: `${baseUrl(env)}/s/<slug>/`,
      mediaBaseUrl: `${baseUrl(env)}/media/`,
      features: {
        'Firestore access': isEmulator(env) || !!env.FIREBASE_SERVICE_ACCOUNT,
        [`Published-site storage (${env.SITES ? 'Workers KV' : env.BUCKET ? 'Cloudflare R2' : 'missing'})`]: !!(env.SITES || env.BUCKET),
        [`Media storage (${mediaBackend(env)})`]: media.ok,
        'Cloudflare API (domains)': cfConfigured(env),
        'Cloudflare for SaaS (CNAME domains)': !!(env.SAAS_ZONE_ID && env.SAAS_CNAME_TARGET && cfConfigured(env)),
        'Session secret (password pages, analytics salt)': !!env.SESSION_SECRET,
        'Rate limiting': !!env.FORM_LIMITER,
      },
    })
  }
  const user = await requireUser(req, env)
  if (p === '/api/cloudflare/check' && m === 'GET') {
    const owners = await query(env, 'workspaceMembers', [['userId', 'EQUAL', user.uid], ['role', 'EQUAL', 'owner']], { limit: 1 })
    if (!owners.length) throw new HttpError(403, 'Only workspace owners can check the Cloudflare connection')
    return json(await checkCloudflare(env))
  }
  let r: RegExpExecArray | null
  if ((r = /^\/api\/websites\/([^/]+)\/publish$/.exec(p)) && m === 'POST') return publish(env, user, r[1], ctx)
  if ((r = /^\/api\/websites\/([^/]+)\/rollback$/.exec(p)) && m === 'POST') return rollback(env, user, r[1], String((await readJson<{ deploymentId: string }>(req)).deploymentId || ''))
  if ((r = /^\/api\/websites\/([^/]+)\/unpublish$/.exec(p)) && m === 'POST') return unpublish(env, user, r[1], !!(await readJson<{ deleteFiles?: boolean }>(req)).deleteFiles)
  if ((r = /^\/api\/websites\/([^/]+)\/export$/.exec(p)) && m === 'GET') return exportZip(env, user, r[1])
  if ((r = /^\/api\/websites\/([^/]+)\/preview-tokens$/.exec(p))) return m === 'POST' ? createToken(req, env, user, r[1]) : listTokens(env, user, r[1])
  if ((r = /^\/api\/websites\/([^/]+)\/preview-tokens\/([^/]+)$/.exec(p)) && m === 'DELETE') return revokeToken(env, user, r[1], r[2])
  if ((r = /^\/api\/websites\/([^/]+)\/integrations$/.exec(p))) return m === 'PUT' ? saveIntegrations(req, env, user, r[1]) : getIntegrations(env, user, r[1])
  if ((r = /^\/api\/websites\/([^/]+)\/integrations\/test$/.exec(p)) && m === 'POST') return testIntegration(req, env, user, r[1])
  if ((r = /^\/api\/websites\/([^/]+)\/integrations\/mailchimp\/lists$/.exec(p)) && m === 'POST') return mailchimpLists(req, env, user, r[1])
  if (p === '/api/ai/models' && m === 'GET') return listModels(env)
  if (p === '/api/ai/chat' && m === 'POST') return aiChat(req, env, user)
  if (p === '/api/assets' && m === 'POST') return uploadAsset(req, env, user)
  if ((r = /^\/api\/assets\/([^/]+)$/.exec(p)) && m === 'DELETE') return deleteAsset(env, user, decodeURIComponent(r[1]))
  if (p === '/api/domains/inspect' && m === 'POST') return inspect(req, env, user)
  if (p === '/api/domains' && m === 'POST') return createDomain(req, env, user)
  if ((r = /^\/api\/domains\/([^/]+)\/zone$/.exec(p)) && m === 'POST') return createDomainZone(env, user, decodeURIComponent(r[1]))
  if ((r = /^\/api\/domains\/([^/]+)\/verify$/.exec(p)) && m === 'POST') return verifyDomain(req, env, user, decodeURIComponent(r[1]))
  if ((r = /^\/api\/domains\/([^/]+)$/.exec(p))) {
    const id = decodeURIComponent(r[1])
    if (m === 'GET') return getDomainDetail(env, user, id)
    if (m === 'PATCH') return patchDomain(req, env, user, id)
    if (m === 'DELETE') return removeDomain(env, user, id)
  }
  throw new HttpError(404, 'Not found')
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url)
    try {
      if (url.pathname.startsWith('/api/')) {
        if (url.host !== env.API_HOST && !url.hostname.endsWith('.workers.dev') && !isEmulator(env)) return new Response('Not found', { status: 404 })
        if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(req, env) })
        try {
          return withCors(await api(req, env, ctx, url), req, env)
        } catch (e) {
          const err = e instanceof HttpError ? e : new HttpError(500, e instanceof Error ? e.message : 'Internal error')
          if (err.status >= 500) console.error(e)
          return withCors(json({ error: err.message, code: err.code, details: err.details }, err.status), req, env)
        }
      }
      if (url.pathname.startsWith('/media/')) return serveMedia(req, env, ctx, decodeURIComponent(url.pathname.slice('/media/'.length)))
      const pv = /^\/p\/([A-Za-z0-9_-]+)(\/.*)?$/.exec(url.pathname)
      if (pv && !(await siteStore(env).exists(`routes/host/${url.hostname}.json`))) return servePreview(env, pv[1], pv[2] || '/')
      const site = await resolveSite(env, url)
      if (site instanceof Response) return site
      if (!site) return landingPage()
      return await serveSite(req, env, ctx, site)
    } catch (e) {
      console.error(e)
      return new Response('Something went wrong.', { status: 500 })
    }
  },
} satisfies ExportedHandler<Env>

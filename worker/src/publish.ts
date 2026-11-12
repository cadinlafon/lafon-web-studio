/* eslint-disable @typescript-eslint/no-explicit-any */
import type { AuthUser } from './auth'
import { audit, loadWebsiteFor } from './authz'
import { baseUrl, type Env } from './env'
import { commit, getDoc, query, SERVER_TIME, updateDoc, type Doc, type Write } from './firestore'
import { HttpError, json, randomId } from './http'
import { contentType, deletePrefix, deployPrefix, getCurrent, getJson, getManifest, invalidateCurrent, putJson, siteStore, type Current, type Manifest } from './storage'
import { buildZip } from './zip'
import { getMedia } from './media'
import { createConfig } from '../../src/shared/blocks'
import { collectForms, collectReusableIds, default404, pageFile, pagePath, parseContent, renderDocument, renderRobots, renderSitemap } from '../../src/shared/render'
import { withFrozen, type FrozenItem } from '../../src/shared/frozen'
import type { Page, Website } from '../../src/shared/types'

const config = createConfig()
const KEEP_DEPLOYMENTS = 10
const RESERVED = new Set(['_forms', '_lps', 'media', 'api', 'sitemap.xml', 'robots.txt', '404', '_preview', '_protected'])

export function defaultSiteUrl(env: Env, slug: string) {
  return `${baseUrl(env)}/s/${slug}/`
}

export async function loadPages(env: Env, site: Doc): Promise<Page[]> {
  const rows = await query(env, 'pages', [
    ['workspaceId', 'EQUAL', site.workspaceId],
    ['websiteId', 'EQUAL', site.id],
  ])
  return rows as unknown as Page[]
}

export async function loadReusables(env: Env, workspaceId: string, ids: string[]) {
  const out: Record<string, { name: string; item: unknown }> = {}
  await Promise.all(
    ids.map(async (id) => {
      const d = await getDoc(env, `reusableComponents/${id}`)
      if (d && d.workspaceId === workspaceId) out[id] = { name: d.name, item: JSON.parse(d.contentJson) }
    }),
  )
  return out
}

/** Validate a website before building. Returns human-readable problems. */
export function validateSite(site: Doc, pages: Page[]): string[] {
  const problems: string[] = []
  if (!site.slug || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(site.slug)) problems.push('The website slug is invalid. Use lowercase letters, numbers and dashes (Settings → General).')
  if (!pages.length) problems.push('The website has no pages.')
  const homes = pages.filter((p) => p.isHomepage)
  if (homes.length !== 1) problems.push(homes.length ? 'More than one page is marked as the homepage.' : 'No page is set as the homepage.')
  const seen = new Map<string, string>()
  for (const p of pages) {
    if (p.isHomepage) continue
    if (!p.slug || !/^[a-z0-9][a-z0-9-]*(\/[a-z0-9][a-z0-9-]*)*$/.test(p.slug)) problems.push(`Page “${p.name}” has an invalid URL slug.`)
    else if (RESERVED.has(p.slug.split('/')[0])) problems.push(`Page “${p.name}” uses a reserved URL (/${p.slug}/).`)
    if (seen.has(p.slug)) problems.push(`Pages “${seen.get(p.slug)}” and “${p.name}” both use /${p.slug}/.`)
    seen.set(p.slug, p.name)
    try {
      JSON.parse(p.contentJson || '{}')
    } catch {
      problems.push(`Page “${p.name}” has corrupted content. Restore a previous version from History.`)
    }
  }
  return problems
}

type BuildOutput = { files: Map<string, string>; manifest: Omit<Manifest, 'deploymentId' | 'version' | 'createdAt' | 'files'>; origin: string }

/** Render every page of a site into static files (shared by publishing and draft previews). */
export async function buildSite(env: Env, site: Website & Doc, pages: Page[], origin: string, mode: 'publish' | 'preview'): Promise<BuildOutput> {
  const files = new Map<string, string>()
  const forms: Manifest['forms'] = {}
  const protectedPages: Manifest['protected'] = {}
  const frozen = (await query(env, 'frozenItems', [
    ['workspaceId', 'EQUAL', site.workspaceId],
    ['websiteId', 'EQUAL', site.id],
  ])) as unknown as FrozenItem[]
  const datas = pages.map((p) => ({ page: p, data: withFrozen(parseContent(p.contentJson), frozen, p.id) }))
  const reusableIds = [...new Set(datas.flatMap((d) => collectReusableIds(config, d.data)))]
  const reusables = await loadReusables(env, site.workspaceId, reusableIds)
  // Linked components may themselves contain forms: include their items when collecting.
  const notFoundId = site.settings?.notFoundPageId
  for (const { page, data } of datas) {
    const path = pagePath(page)
    const html = renderDocument({ config, website: site, page, pages, data, reusables, mode, siteOrigin: origin, includeCustomCode: true, path })
    const file = page.protection?.enabled ? `_protected/${pageFile(page)}` : pageFile(page)
    if (page.id !== notFoundId) files.set(file, html)
    if (page.protection?.enabled) protectedPages[path] = { salt: page.protection.salt, hash: page.protection.hash, iterations: page.protection.iterations }
    const reusableItems = Object.values(reusables).map((r) => r.item) as any[]
    for (const f of collectForms(config, { ...data, content: [...(data.content as any[]), ...reusableItems] })) forms[f.formId] = { name: f.name, fields: f.fields, pagePath: path }
  }
  const nf = pages.find((p) => p.id === notFoundId)
  if (nf) {
    const data = withFrozen(parseContent(nf.contentJson), frozen, nf.id)
    files.set('404.html', renderDocument({ config, website: site, page: { ...nf, seo: { ...nf.seo, noindex: true } }, pages, data, reusables, mode, siteOrigin: origin, includeCustomCode: true, path: '/' }))
  } else files.set('404.html', default404(site.name))
  const lastmod = new Date().toISOString().slice(0, 10)
  files.set('sitemap.xml', renderSitemap(origin, pages.filter((p) => p.id !== notFoundId), lastmod))
  files.set('robots.txt', renderRobots(origin, site.settings?.robotsTxt))
  return {
    files,
    origin,
    manifest: {
      websiteId: site.id,
      workspaceId: site.workspaceId,
      siteName: site.name,
      forms,
      protected: protectedPages,
      redirects: (site.settings?.redirects || []).filter((r: any) => typeof r?.from === 'string' && r.from.startsWith('/') && typeof r?.to === 'string' && r.to),
      analytics: site.settings?.analyticsEnabled !== false,
    },
  }
}

export async function publish(env: Env, user: AuthUser, websiteId: string, ctx: ExecutionContext): Promise<Response> {
  const { site } = await loadWebsiteFor(env, user, websiteId, 'admin')
  if (site.status === 'archived') throw new HttpError(400, 'Unarchive this website before publishing.')
  const startedMs = site.publishStartedAt?.toMillis?.() || 0
  if (site.status === 'publishing' && Date.now() - startedMs < 120_000) throw new HttpError(409, 'A publish is already in progress for this website.')

  const pages = await loadPages(env, site)
  const problems = validateSite(site, pages)
  if (problems.length) throw new HttpError(422, problems.join(' '), 'validation_failed', problems)

  // The default URL slug must not belong to another website.
  const slugRoute = await getJson<{ websiteId: string }>(env, `routes/slug/${site.slug}.json`)
  if (slugRoute && slugRoute.websiteId !== site.id) throw new HttpError(409, `The site slug “${site.slug}” is used by another website. Change it in Settings → General.`)

  const version = (Number(site.publishVersion) || 0) + 1
  const deploymentId = `${Date.now().toString(36)}-${randomId(6)}`
  const jobId = randomId(12)
  await commit(env, [
    { path: `publishingJobs/${jobId}`, mustNotExist: true, data: { websiteId: site.id, workspaceId: site.workspaceId, status: 'building', deploymentId, version, startedAt: SERVER_TIME, startedBy: user.uid, errorMessage: null, isRollback: false } },
    { path: `websites/${site.id}`, mustExist: true, data: { status: 'publishing', publishStartedAt: SERVER_TIME } },
  ])

  const previous = await getCurrent(env, site.id, true)
  try {
    const origin = site.primaryHostname ? `https://${site.primaryHostname}` : defaultSiteUrl(env, site.slug).replace(/\/$/, '')
    const built = await buildSite(env, site as any, pages, origin, 'publish')
    await updateDoc(env, `publishingJobs/${jobId}`, { status: 'deploying', fileCount: built.files.size })
    const prefix = deployPrefix(site.id, deploymentId)
    const keys = [...built.files.keys()]
    for (let i = 0; i < keys.length; i += 20) {
      await Promise.all(keys.slice(i, i + 20).map((k) => siteStore(env).put(prefix + k, built.files.get(k)!, contentType(k))))
    }
    const manifest: Manifest = { ...built.manifest, deploymentId, version, createdAt: new Date().toISOString(), files: keys }
    await putJson(env, `${prefix}_lps/manifest.json`, manifest)
    // Confirm the deployment is complete and readable before switching traffic to it.
    const check = await siteStore(env).exists(`${prefix}index.html`)
    const checkManifest = await getJson<Manifest>(env, `${prefix}_lps/manifest.json`)
    if (!check || !checkManifest || checkManifest.files.length !== keys.length) throw new Error('Deployment verification failed (files missing in storage).')

    const current: Current = { deploymentId, version, slug: site.slug, publishedAt: manifest.createdAt, workspaceId: site.workspaceId }
    await putJson(env, `sites/${site.id}/current.json`, current) // atomic switch
    invalidateCurrent(site.id)
    await putJson(env, `routes/slug/${site.slug}.json`, { websiteId: site.id })
    if (previous?.slug && previous.slug !== site.slug) {
      const old = await getJson<{ websiteId: string }>(env, `routes/slug/${previous.slug}.json`)
      if (old?.websiteId === site.id) await siteStore(env).delete([`routes/slug/${previous.slug}.json`])
    }

    const url = site.primaryHostname ? `https://${site.primaryHostname}/` : defaultSiteUrl(env, site.slug)
    const writes: Write[] = [
      { path: `publishingJobs/${jobId}`, data: { status: 'succeeded', completedAt: SERVER_TIME, deploymentUrl: url } },
      { path: `websites/${site.id}`, data: { status: 'published', currentDeploymentId: deploymentId, publishVersion: version, publishedAt: SERVER_TIME, publishedUrl: defaultSiteUrl(env, site.slug), lastPublishError: null } },
    ]
    // Snapshot every page as a version and record what is live.
    const latest = await Promise.all(
      pages.map((p) =>
        query(env, 'pageVersions', [['workspaceId', 'EQUAL', site.workspaceId], ['pageId', 'EQUAL', p.id]], { orderBy: ['versionNumber', 'DESCENDING'], limit: 1 })
          .then((r) => Number(r[0]?.versionNumber) || 0)
          .catch(() => 0),
      ),
    )
    for (const [i, p] of pages.entries()) {
      writes.push({ path: `pageVersions/${randomId(12)}`, mustNotExist: true, data: { pageId: p.id, websiteId: site.id, workspaceId: site.workspaceId, versionNumber: latest[i] + 1, contentJson: p.contentJson, label: `Published v${version}`, createdAt: SERVER_TIME, createdBy: user.uid } })
      writes.push({ path: `pages/${p.id}`, data: { publishedVersion: p.revision ?? null } })
    }
    for (const [formId, f] of Object.entries(built.manifest.forms)) {
      writes.push({ path: `forms/${site.id}_${formId}`, data: { websiteId: site.id, workspaceId: site.workspaceId, formId, name: f.name, pagePath: f.pagePath, configuration: { fields: f.fields }, createdAt: SERVER_TIME } })
    }
    await commit(env, writes)
    await audit(env, user, site.workspaceId, 'website.publish', site.name, { version, deploymentId })
    ctx.waitUntil(pruneDeployments(env, site.id, deploymentId))
    const job = await getDoc(env, `publishingJobs/${jobId}`)
    return json({ job, url })
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    await commit(env, [
      { path: `publishingJobs/${jobId}`, data: { status: 'failed', completedAt: SERVER_TIME, errorMessage: message } },
      { path: `websites/${site.id}`, data: { status: 'failed', lastPublishError: previous ? `${message} — the previous version is still live.` : message } },
    ]).catch(() => {})
    ctx.waitUntil(deletePrefix(env, deployPrefix(site.id, deploymentId)).catch(() => {}))
    throw new HttpError(500, previous ? `${message} The previous version is still live.` : message)
  }
}

async function pruneDeployments(env: Env, siteId: string, keepId: string) {
  const list = await siteStore(env).list(`sites/${siteId}/deploys/`, '/')
  const ids = list.prefixes.map((p) => p.split('/').slice(-2)[0]).sort()
  const stale = ids.slice(0, Math.max(0, ids.length - KEEP_DEPLOYMENTS)).filter((id) => id !== keepId)
  for (const id of stale) await deletePrefix(env, deployPrefix(siteId, id))
}

export async function rollback(env: Env, user: AuthUser, websiteId: string, deploymentId: string): Promise<Response> {
  const { site } = await loadWebsiteFor(env, user, websiteId, 'admin')
  if (!/^[a-z0-9-]{6,40}$/.test(deploymentId || '')) throw new HttpError(400, 'Invalid deployment')
  const manifest = await getManifest(env, site.id, deploymentId)
  if (!manifest || manifest.websiteId !== site.id) throw new HttpError(404, 'That deployment is no longer available (only the last 10 are kept).')
  await putJson(env, `sites/${site.id}/current.json`, { deploymentId, version: manifest.version, slug: site.slug, publishedAt: new Date().toISOString(), workspaceId: site.workspaceId } satisfies Current)
  invalidateCurrent(site.id)
  await putJson(env, `routes/slug/${site.slug}.json`, { websiteId: site.id })
  const jobId = randomId(12)
  const url = site.primaryHostname ? `https://${site.primaryHostname}/` : defaultSiteUrl(env, site.slug)
  await commit(env, [
    { path: `publishingJobs/${jobId}`, mustNotExist: true, data: { websiteId: site.id, workspaceId: site.workspaceId, status: 'succeeded', deploymentId, version: manifest.version, startedAt: SERVER_TIME, completedAt: SERVER_TIME, startedBy: user.uid, isRollback: true, deploymentUrl: url, fileCount: manifest.files.length } },
    { path: `websites/${site.id}`, data: { status: 'published', currentDeploymentId: deploymentId, publishedAt: SERVER_TIME, lastPublishError: null } },
  ])
  await audit(env, user, site.workspaceId, 'website.rollback', site.name, { version: manifest.version, deploymentId })
  return json({ job: await getDoc(env, `publishingJobs/${jobId}`), url })
}

export async function unpublish(env: Env, user: AuthUser, websiteId: string, deleteFiles: boolean): Promise<Response> {
  const { site } = await loadWebsiteFor(env, user, websiteId, deleteFiles ? 'owner' : 'admin')
  await siteStore(env).delete([`sites/${site.id}/current.json`])
  invalidateCurrent(site.id)
  const slugRoute = await getJson<{ websiteId: string }>(env, `routes/slug/${site.slug}.json`)
  if (slugRoute?.websiteId === site.id) await siteStore(env).delete([`routes/slug/${site.slug}.json`])
  if (deleteFiles) {
    // Full removal (website deletion): files, host routes, Cloudflare custom domains and domain records.
    await deletePrefix(env, `sites/${site.id}/`)
    const domains = await query(env, 'domains', [
      ['workspaceId', 'EQUAL', site.workspaceId],
      ['websiteId', 'EQUAL', site.id],
    ])
    const { disconnectDomain } = await import('./domains')
    for (const d of domains) await disconnectDomain(env, d, true).catch((e) => console.warn('domain cleanup failed', e))
  }
  if (!deleteFiles) await updateDoc(env, `websites/${site.id}`, { status: 'draft', currentDeploymentId: null, publishedUrl: null })
  await audit(env, user, site.workspaceId, deleteFiles ? 'website.delete' : 'website.unpublish', site.name)
  return json({ ok: true })
}

/** Download the live deployment as a portable ZIP, with media files bundled and URLs rewritten. */
export async function exportZip(env: Env, user: AuthUser, websiteId: string): Promise<Response> {
  const { site } = await loadWebsiteFor(env, user, websiteId, 'editor')
  const current = await getCurrent(env, site.id, true)
  if (!current) throw new HttpError(400, 'Publish the website before exporting it.')
  const manifest = await getManifest(env, site.id, current.deploymentId)
  if (!manifest) throw new HttpError(404, 'Live deployment files not found.')
  const prefix = deployPrefix(site.id, current.deploymentId)
  const mediaBase = `${baseUrl(env)}/media/`
  const media = new Map<string, string>()
  const out: { path: string; data: Uint8Array }[] = []
  const enc = new TextEncoder()
  for (const f of manifest.files) {
    if (f.startsWith('_protected/')) continue // password-protected pages need the server; they are not exported
    const original = await siteStore(env).text(prefix + f)
    if (original === null) continue
    let text = original
    if (f.endsWith('.html')) {
      const depth = f.split('/').length - 1
      const up = '../'.repeat(depth)
      text = text.split(mediaBase).join(`${up}assets/`)
      for (const m of original.matchAll(/\/media\/([A-Za-z0-9_\-./%]+)/g)) media.set(m[1], `assets/${m[1]}`)
      // Forms post to the Page Studio server; keep them working by pointing at the absolute endpoint.
      text = text.replace(/action="(?:\.\.\/)*_forms\//g, `action="${site.primaryHostname ? `https://${site.primaryHostname}` : defaultSiteUrl(env, site.slug).replace(/\/$/, '')}/_forms/`)
    }
    out.push({ path: f, data: enc.encode(text) })
  }
  for (const [key, path] of media) {
    const obj = await getMedia(env, `media/${decodeURIComponent(key)}`)
    if (obj?.body) out.push({ path, data: new Uint8Array(await new Response(obj.body).arrayBuffer()) })
  }
  out.push({ path: 'README.txt', data: enc.encode(`${site.name} — exported from LaFon Page Studio on ${new Date().toISOString()}\n\nUpload these files to any static host. Forms submit to the original Page Studio server.\nPassword-protected pages are not included because they require server-side checks.\n`) })
  await audit(env, user, site.workspaceId, 'website.export', site.name)
  return new Response(buildZip(out), { headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${site.slug}.zip"`, 'Cache-Control': 'no-store' } })
}

export async function updatePublishedFlag(env: Env, websiteId: string, data: Record<string, unknown>) {
  await updateDoc(env, `websites/${websiteId}`, data)
}

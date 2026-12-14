/* eslint-disable @typescript-eslint/no-explicit-any */
import type { AuthUser } from './auth'
import { audit, requireRole } from './authz'
import { attachWorkerDomain, certificateStatus, cfConfigured, createCustomHostname, createZone, deleteCustomHostname, detachWorkerDomain, dohLookup, findZone, getCustomHostname, listDnsRecords, recheckCustomHostname, type CustomHostname } from './cloudflare'
import { detectDnsProvider } from '../../src/shared/dnsProviders'
import type { Env } from './env'
import { commit, getDoc, query, SERVER_TIME, type Doc, type Write } from './firestore'
import { HttpError, json, readJson } from './http'
import { putJson, siteStore } from './storage'

const HOSTNAME_RE = /^(?=.{4,253}$)(?!-)([a-z0-9-]{1,63}(?<!-)\.)+[a-z]{2,63}$/
// Common multi-part public suffixes; good enough for a private tool (documented limitation).
const MULTI_SUFFIX = new Set(['co.uk', 'org.uk', 'ac.uk', 'com.au', 'net.au', 'org.au', 'co.nz', 'co.jp', 'com.br', 'com.mx', 'co.in', 'co.za'])

export function normalizeHostname(input: unknown): string {
  const h = String(input || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.$/, '')
  if (!HOSTNAME_RE.test(h)) throw new HttpError(400, 'Enter a valid domain such as example.com or www.example.com')
  return h
}

export function apexOf(hostname: string): string {
  const parts = hostname.split('.')
  const last2 = parts.slice(-2).join('.')
  return MULTI_SUFFIX.has(last2) ? parts.slice(-3).join('.') : last2
}

async function liveDns(hostname: string, apex: string) {
  const [ns, a, aaaa, cname, mxRaw, txt, dmarc] = await Promise.all([
    dohLookup(apex, 'NS'),
    dohLookup(hostname, 'A'),
    dohLookup(hostname, 'AAAA'),
    dohLookup(hostname, 'CNAME'),
    dohLookup(apex, 'MX'),
    dohLookup(apex, 'TXT'),
    dohLookup(`_dmarc.${apex}`, 'TXT'),
  ])
  // "0 ." is a null MX (the domain explicitly receives no email).
  const mx = mxRaw.filter((m) => !/^0\s*\.?$/.test(m.trim()))
  return { ns, a, aaaa, cname, mx, txt, dmarc }
}

function guessProvider(ns: string[]): { registrar: string; dnsHost: string; dnsProviderId: string } {
  const p = detectDnsProvider(ns)
  if (p.id !== 'generic') return { registrar: p.id === 'cloudflare' ? 'Unknown (DNS at Cloudflare)' : p.name, dnsHost: p.name, dnsProviderId: p.id }
  return { registrar: ns.length ? 'Unknown' : 'Not found', dnsHost: ns.length ? ns[0] : 'None', dnsProviderId: 'generic' }
}

/** Who the domain is registered with, from public RDAP data (best effort, 4s max). */
async function rdapRegistrar(apex: string): Promise<string | null> {
  try {
    const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(apex)}`, { headers: { Accept: 'application/rdap+json' }, signal: AbortSignal.timeout(4000) })
    if (!res.ok) return null
    const body = (await res.json()) as any
    const reg = (body.entities || []).find((e: any) => (e.roles || []).includes('registrar'))
    const fn = reg?.vcardArray?.[1]?.find((v: any) => v[0] === 'fn')?.[3]
    return typeof fn === 'string' && fn.trim() ? fn.trim().slice(0, 80) : null
  } catch {
    return null
  }
}

const bare = (h: string) => h.toLowerCase().replace(/\.$/, '')

/** CNAME mode: does the hostname point at our target yet? Checked over public DNS, so it works the moment the record is live. */
async function cnameState(env: Env, hostname: string): Promise<{ status: 'ok' | 'wrong' | 'missing'; seen: string[] }> {
  const target = bare(env.SAAS_CNAME_TARGET || '')
  const [cname, a, aaaa] = await Promise.all([dohLookup(hostname, 'CNAME'), dohLookup(hostname, 'A'), dohLookup(hostname, 'AAAA')])
  const seen = [...cname.map((c) => `CNAME ${c}`), ...(cname.length ? [] : [...a.map((x) => `A ${x}`), ...aaaa.map((x) => `AAAA ${x}`)])]
  if (target && cname.some((c) => bare(c) === target)) return { status: 'ok', seen }
  return { status: seen.length ? 'wrong' : 'missing', seen }
}

/** CNAME mode with a root domain: does http://example.com send visitors to the www hostname yet? */
async function apexForwardState(apex: string, hostname: string): Promise<{ status: 'ok' | 'missing' | 'unknown'; location: string | null }> {
  for (const scheme of ['http', 'https']) {
    try {
      const res = await fetch(`${scheme}://${apex}/`, { redirect: 'manual', signal: AbortSignal.timeout(5000) })
      const loc = res.headers.get('location')
      if (res.status >= 300 && res.status < 400 && loc) {
        const to = new URL(loc, `${scheme}://${apex}/`).hostname.toLowerCase()
        if (to === hostname) return { status: 'ok', location: loc }
        if (to !== apex) return { status: 'missing', location: loc }
      } else return { status: 'missing', location: null }
    } catch {
      // try the other scheme; if both fail the root domain doesn't answer at all
    }
  }
  return { status: 'unknown', location: null }
}

/** One plain-language line for a custom hostname that isn't active yet. */
function saasProblem(cn: { status: string; seen: string[] }, ch: CustomHostname | null, target: string, hostname: string): string | null {
  if (cn.status === 'missing') return `We can't find a record for ${hostname} yet. Add the CNAME record below. New records usually show up within a few minutes (sometimes up to an hour).`
  if (cn.status === 'wrong') return `${hostname} still points to ${cn.seen.join(', ')}. Change it to a CNAME pointing to ${target} (delete the old record if your provider won't let you edit it).`
  if (!ch) return 'Record found. Setting up your domain — check again in a minute.'
  if (ch.status !== 'active') return `Record found. Verifying your domain${ch.verification_errors?.length ? ` (${ch.verification_errors.join('; ')})` : ''} — this usually takes 1–5 minutes.`
  if (ch.ssl?.status !== 'active') return 'Verified. Issuing your free HTTPS certificate — this usually takes a few minutes.'
  return null
}

function emailWarnings(live: Awaited<ReturnType<typeof liveDns>>): string[] {
  const w: string[] = []
  if (live.mx.length) w.push(`MX (mail servers): ${live.mx.join(', ')}`)
  const spf = live.txt.filter((t) => t.toLowerCase().startsWith('v=spf1'))
  if (spf.length) w.push(`SPF: ${spf.join(' | ')}`)
  if (live.dmarc.length) w.push(`DMARC: ${live.dmarc.join(' | ')}`)
  if (live.mx.length) w.push('DKIM keys live on selector names (e.g. default._domainkey) that can’t be listed publicly — check Bluehost’s DNS page and copy any *._domainkey records.')
  return w
}

export async function inspect(req: Request, env: Env, user: AuthUser): Promise<Response> {
  const body = await readJson<{ hostname: string; workspaceId?: string }>(req)
  const hostname = normalizeHostname(body.hostname)
  const apex = apexOf(hostname)
  const existing = await getDoc(env, `domains/${hostname}`)
  let alreadyRegistered: { websiteName?: string; sameWorkspace: boolean } | null = null
  if (existing) {
    const member = await getDoc(env, `workspaceMembers/${existing.workspaceId}_${user.uid}`)
    alreadyRegistered = { sameWorkspace: !!member, websiteName: member && existing.websiteId ? (await getDoc(env, `websites/${existing.websiteId}`))?.name : undefined }
  }
  const [live, registrar] = await Promise.all([liveDns(hostname, apex), rdapRegistrar(apex)])
  const zone = cfConfigured(env) ? await findZone(env, apex).catch(() => null) : null
  const guess = guessProvider(live.ns)
  if (registrar) guess.registrar = registrar
  const saasAvailable = !!(env.SAAS_ZONE_ID && env.SAAS_CNAME_TARGET && cfConfigured(env))
  return json({
    hostname,
    apex,
    isApex: hostname === apex,
    alreadyRegistered,
    live,
    nameserversAreCloudflare: live.ns.some((n) => n.endsWith('.ns.cloudflare.com')),
    registrarGuess: guess.registrar,
    dnsHostGuess: guess.dnsHost,
    dnsProviderId: guess.dnsProviderId,
    // The address users would actually connect in CNAME mode (root domains get www).
    connectHostname: hostname === apex ? `www.${hostname}` : hostname,
    zone: zone ? { id: zone.id, status: zone.status, nameServers: zone.name_servers } : null,
    saasAvailable,
    saasTarget: env.SAAS_CNAME_TARGET || null,
    recommended: saasAvailable ? 'saas-cname' : 'cloudflare-zone',
    emailWarnings: emailWarnings(live),
    cloudflareConfigured: cfConfigured(env),
  })
}

export async function createDomain(req: Request, env: Env, user: AuthUser): Promise<Response> {
  const body = await readJson<{ hostname: string; websiteId: string | null; method: 'cloudflare-zone' | 'saas-cname'; workspaceId?: string; forwardApex?: boolean }>(req)
  const hostname = normalizeHostname(body.hostname)
  let workspaceId = body.workspaceId || ''
  if (body.websiteId) {
    const site = await getDoc(env, `websites/${body.websiteId}`)
    if (!site) throw new HttpError(404, 'Website not found')
    workspaceId = site.workspaceId
  }
  if (!workspaceId) {
    const mine = await query(env, 'workspaceMembers', [['userId', 'EQUAL', user.uid], ['role', 'EQUAL', 'owner']], { limit: 1 })
    workspaceId = mine[0]?.workspaceId
  }
  await requireRole(env, user, workspaceId, 'owner')
  const method = body.method === 'saas-cname' ? 'saas-cname' : 'cloudflare-zone'
  const apex = apexOf(hostname)
  if (method === 'saas-cname') {
    if (hostname === apex) throw new HttpError(400, `Root domains can't use a CNAME record. Connect www.${hostname} instead and forward ${hostname} to it.`)
    if (!env.SAAS_ZONE_ID || !env.SAAS_CNAME_TARGET || !cfConfigured(env)) throw new HttpError(400, 'Simple DNS connections aren’t set up on this Page Studio yet (Cloudflare for SaaS: SAAS_ZONE_ID, SAAS_CNAME_TARGET).')
  }
  const [live, registrar] = await Promise.all([liveDns(hostname, apex), rdapRegistrar(apex)])
  const guess = guessProvider(live.ns)
  const domain = {
    workspaceId,
    websiteId: body.websiteId || null,
    hostname,
    apexDomain: apex,
    registrar: registrar || guess.registrar,
    dnsHostName: guess.dnsHost,
    dnsProviderId: guess.dnsProviderId,
    forwardApex: method === 'saas-cname' && !!body.forwardApex && hostname === `www.${apex}`,
    dnsProvider: live.ns.some((n) => n.endsWith('.ns.cloudflare.com')) ? 'cloudflare' : live.ns.length ? 'external' : 'unknown',
    method,
    verificationStatus: 'pending',
    sslStatus: 'pending',
    connectionStatus: 'not-connected',
    isPrimary: false,
    cloudflareZoneId: null,
    cloudflareNameservers: [],
    lastError: null,
    lastCheckedAt: SERVER_TIME,
    createdAt: SERVER_TIME,
    createdBy: user.uid,
  }
  // The document id IS the hostname, so a hostname can only ever be registered once across the whole app.
  try {
    await commit(env, [{ path: `domains/${hostname}`, data: domain, mustNotExist: true }])
  } catch (e) {
    if (e instanceof HttpError && e.code === 'already_exists') throw new HttpError(409, `${hostname} is already registered in LaFon Page Studio.`)
    throw e
  }
  if (cfConfigured(env) && method === 'cloudflare-zone') {
    const zone = await findZone(env, apex).catch(() => null)
    if (zone) await commit(env, [{ path: `domains/${hostname}`, data: { cloudflareZoneId: zone.id, cloudflareNameservers: zone.name_servers, verificationStatus: zone.status === 'active' ? 'pending' : 'awaiting-nameservers' } }])
  }
  if (method === 'saas-cname') {
    try {
      await createCustomHostname(env, hostname)
    } catch (e) {
      await commit(env, [{ path: `domains/${hostname}`, data: { lastError: e instanceof Error ? e.message : String(e), connectionStatus: 'error' } }])
    }
  }
  await audit(env, user, workspaceId, 'domain.add', hostname, { method })
  return json({ domain: { ...(await getDoc(env, `domains/${hostname}`)) } }, 201)
}

async function loadDomain(env: Env, user: AuthUser, id: string, min: 'viewer' | 'owner') {
  const d = await getDoc(env, `domains/${normalizeHostname(id)}`)
  if (!d) throw new HttpError(404, 'Domain not found')
  await requireRole(env, user, d.workspaceId, min)
  return d
}

export async function getDomainDetail(env: Env, user: AuthUser, id: string): Promise<Response> {
  const d = await loadDomain(env, user, id, 'viewer')
  const notes: string[] = []
  const instructions: any = { method: d.method, notes }
  if (d.method === 'cloudflare-zone') {
    if (d.cloudflareZoneId && cfConfigured(env)) {
      const zone = await findZone(env, d.apexDomain).catch(() => null)
      instructions.nameservers = zone?.name_servers || d.cloudflareNameservers || []
      if (zone && zone.status !== 'active') {
        // Compare what is live today (at Bluehost) with what Cloudflare imported, so nothing is lost when nameservers change.
        const [records, live] = await Promise.all([listDnsRecords(env, zone.id).catch(() => []), liveDns(d.hostname, d.apexDomain)])
        instructions.importedRecords = records.map((r) => ({ type: r.type, name: r.name, content: r.content, priority: r.priority }))
        const has = (type: string, name: string, content: string) => records.some((r) => r.type === type && r.name === name && r.content.replace(/\.$/, '').toLowerCase() === content.toLowerCase())
        const missing: any[] = []
        for (const mx of live.mx) {
          const [prio, host] = mx.split(/\s+/)
          if (!has('MX', d.apexDomain, host || mx)) missing.push({ type: 'MX', name: d.apexDomain, content: host || mx, priority: Number(prio) || undefined })
        }
        for (const t of live.txt) if (!records.some((r) => r.type === 'TXT' && r.name === d.apexDomain && r.content.replace(/"/g, '') === t)) missing.push({ type: 'TXT', name: d.apexDomain, content: t })
        for (const t of live.dmarc) if (!records.some((r) => r.type === 'TXT' && r.name === `_dmarc.${d.apexDomain}`)) missing.push({ type: 'TXT', name: `_dmarc.${d.apexDomain}`, content: t })
        instructions.missingRecords = missing
        notes.push('Cloudflare cannot see DKIM records (selector._domainkey) automatically. If you send email from this domain, copy them from Bluehost into Cloudflare before switching nameservers.')
      }
      if (zone?.status === 'active') notes.push('Nameservers are pointing to Cloudflare. Click “Check now” to connect the website and provision HTTPS.')
    } else if (!cfConfigured(env)) notes.push('Configure CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID on the Worker to continue.')
  } else {
    const target = env.SAAS_CNAME_TARGET || ''
    const [ch, cn, fwd] = await Promise.all([
      cfConfigured(env) ? getCustomHostname(env, d.hostname).catch(() => null) : Promise.resolve(null),
      cnameState(env, d.hostname),
      d.forwardApex ? apexForwardState(d.apexDomain, d.hostname) : Promise.resolve(null),
    ])
    const sub = d.hostname.slice(0, -(d.apexDomain.length + 1)) || '@'
    instructions.records = [{ type: 'CNAME', name: sub, fullName: d.hostname, content: target }]
    // Only needed if automatic verification gets stuck (e.g. the DNS host proxies or flattens the CNAME).
    const backup: any[] = []
    if (ch?.ownership_verification) backup.push({ type: 'TXT', name: ch.ownership_verification.name.replace(`.${d.apexDomain}`, ''), fullName: ch.ownership_verification.name, content: ch.ownership_verification.value })
    for (const v of ch?.ssl?.validation_records || []) if (v.txt_name && v.txt_value) backup.push({ type: 'TXT', name: v.txt_name.replace(`.${d.apexDomain}`, ''), fullName: v.txt_name, content: v.txt_value })
    instructions.backupRecords = backup
    instructions.dnsProviderId = d.dnsProviderId || guessProvider((await dohLookup(d.apexDomain, 'NS'))).dnsProviderId
    instructions.check = {
      dns: cn.status,
      seen: cn.seen,
      verified: ch?.status === 'active',
      https: ch?.ssl?.status === 'active',
      live: d.connectionStatus === 'connected',
      problem: d.connectionStatus === 'connected' ? null : saasProblem(cn, ch, target, d.hostname),
      apexForward: fwd ? fwd.status : null,
      apexLocation: fwd?.location || null,
    }
  }
  return json({ domain: d, instructions })
}

export async function createDomainZone(env: Env, user: AuthUser, id: string): Promise<Response> {
  const d = await loadDomain(env, user, id, 'owner')
  if (d.method !== 'cloudflare-zone') throw new HttpError(400, 'This domain uses CNAME mode')
  const zone = (await findZone(env, d.apexDomain)) || (await createZone(env, d.apexDomain))
  await commit(env, [{ path: `domains/${d.id}`, data: { cloudflareZoneId: zone.id, cloudflareNameservers: zone.name_servers, verificationStatus: zone.status === 'active' ? 'pending' : 'awaiting-nameservers', lastCheckedAt: SERVER_TIME, lastError: null } }])
  await audit(env, user, d.workspaceId, 'domain.zone.create', d.apexDomain, { zoneId: zone.id })
  return json({ zone: { id: zone.id, status: zone.status, nameServers: zone.name_servers } })
}

/** Re-check DNS/ownership, attach the hostname to the Worker, check HTTPS and write the routing entry. */
export async function verifyDomain(req: Request, env: Env, user: AuthUser, id: string): Promise<Response> {
  const d = await loadDomain(env, user, id, 'owner')
  const body = await readJson<{ overrideExistingRecord?: boolean }>(req)
  const patch: Record<string, any> = { lastCheckedAt: SERVER_TIME }
  try {
    if (!cfConfigured(env)) throw new HttpError(503, 'Cloudflare API is not configured on the Worker.')
    if (d.method === 'cloudflare-zone') {
      const zone = await findZone(env, d.apexDomain)
      if (!zone) throw new HttpError(400, `Add ${d.apexDomain} to Cloudflare first (step 1).`)
      patch.cloudflareZoneId = zone.id
      patch.cloudflareNameservers = zone.name_servers
      if (zone.status !== 'active') {
        // Ask Cloudflare to re-check nameservers now instead of waiting for its schedule.
        await fetch(`https://api.cloudflare.com/client/v4/zones/${zone.id}/activation_check`, { method: 'PUT', headers: { Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}` } }).catch(() => {})
        const live = await dohLookup(d.apexDomain, 'NS')
        Object.assign(patch, { verificationStatus: 'awaiting-nameservers', dnsProvider: live.some((n) => n.endsWith('.ns.cloudflare.com')) ? 'cloudflare' : 'external', connectionStatus: 'connecting', lastError: `Waiting for nameservers. Currently: ${live.join(', ') || 'none found'}. Expected: ${zone.name_servers.join(', ')}.` })
      } else {
        patch.verificationStatus = 'verified'
        patch.verifiedAt = SERVER_TIME
        patch.dnsProvider = 'cloudflare'
        await attachWorkerDomain(env, zone.id, d.hostname, !!body.overrideExistingRecord)
        patch.sslStatus = await certificateStatus(env, zone.id, d.hostname)
        patch.connectionStatus = 'connected'
        patch.lastError = patch.sslStatus === 'active' ? null : 'Connected. Cloudflare is issuing the HTTPS certificate — this usually takes a few minutes.'
      }
    } else {
      const cn = await cnameState(env, d.hostname)
      let ch = (await getCustomHostname(env, d.hostname)) || (await createCustomHostname(env, d.hostname))
      // The record just appeared: nudge Cloudflare to validate now instead of on its own schedule.
      if (cn.status === 'ok' && (ch.status !== 'active' || ch.ssl?.status !== 'active')) {
        await recheckCustomHostname(env, ch)
        ch = (await getCustomHostname(env, d.hostname)) || ch
      }
      const live = ch.status === 'active' && ch.ssl?.status === 'active'
      patch.dnsStatus = cn.status
      patch.verificationStatus = ch.status === 'active' ? 'verified' : 'pending'
      patch.sslStatus = ch.ssl?.status === 'active' ? 'active' : 'pending'
      patch.connectionStatus = live ? 'connected' : 'connecting'
      patch.dnsProvider = 'external'
      patch.lastError = live ? null : saasProblem(cn, ch, env.SAAS_CNAME_TARGET || '', d.hostname)
      if (ch.status === 'active') patch.verifiedAt = SERVER_TIME
      if (d.forwardApex) patch.apexForwardStatus = (await apexForwardState(d.apexDomain, d.hostname)).status
    }
  } catch (e) {
    if (e instanceof HttpError && e.code === 'dns_conflict') {
      await commit(env, [{ path: `domains/${d.id}`, data: { ...patch, connectionStatus: 'connecting', lastError: e.message } }])
      throw e
    }
    patch.connectionStatus = 'error'
    patch.lastError = e instanceof Error ? e.message : String(e)
  }
  await commit(env, [{ path: `domains/${d.id}`, data: patch }])
  if (patch.connectionStatus === 'connected') await syncRoutes(env, d.websiteId)
  if (patch.connectionStatus !== d.connectionStatus) await audit(env, user, d.workspaceId, 'domain.verify', d.hostname, { status: patch.connectionStatus })
  return json({ domain: await getDoc(env, `domains/${d.id}`) })
}

/** Rewrite routes/host/* for every connected domain of a website (and set the primary hostname). */
export async function syncRoutes(env: Env, websiteId: string | null) {
  if (!websiteId) return
  const site = await getDoc(env, `websites/${websiteId}`)
  if (!site) return
  const domains = await query(env, 'domains', [['workspaceId', 'EQUAL', site.workspaceId], ['websiteId', 'EQUAL', websiteId]])
  const connected = domains.filter((x) => x.connectionStatus === 'connected')
  let primary = connected.find((x) => x.isPrimary) || null
  if (!primary && connected.length === 1) primary = connected[0]
  for (const dom of connected) await putJson(env, `routes/host/${dom.hostname}.json`, { websiteId, primaryHostname: primary?.hostname || null })
  const writes: Write[] = [{ path: `websites/${websiteId}`, data: { primaryDomainId: primary?.id || null, primaryHostname: primary?.hostname || null } }]
  if (primary && !primary.isPrimary) writes.push({ path: `domains/${primary.id}`, data: { isPrimary: true } })
  await commit(env, writes)
}

export async function patchDomain(req: Request, env: Env, user: AuthUser, id: string): Promise<Response> {
  const d = await loadDomain(env, user, id, 'owner')
  const body = await readJson<{ websiteId?: string | null; isPrimary?: boolean }>(req)
  const writes: Write[] = []
  if (body.websiteId !== undefined && body.websiteId !== d.websiteId) {
    if (body.websiteId) {
      const site = await getDoc(env, `websites/${body.websiteId}`)
      if (!site || site.workspaceId !== d.workspaceId) throw new HttpError(400, 'Website not found in this workspace')
    }
    const oldSite = d.websiteId
    writes.push({ path: `domains/${d.id}`, data: { websiteId: body.websiteId || null, isPrimary: false } })
    await commit(env, writes)
    if (!body.websiteId) await siteStore(env).delete([`routes/host/${d.hostname}.json`])
    if (oldSite) {
      const old = await getDoc(env, `websites/${oldSite}`)
      if (old?.primaryDomainId === d.id) await commit(env, [{ path: `websites/${oldSite}`, data: { primaryDomainId: null, primaryHostname: null } }])
      await syncRoutes(env, oldSite)
    }
    await syncRoutes(env, body.websiteId || null)
    await audit(env, user, d.workspaceId, 'domain.reassign', d.hostname, { from: oldSite, to: body.websiteId })
  }
  if (body.isPrimary) {
    if (!d.websiteId) throw new HttpError(400, 'Assign the domain to a website first')
    const siblings = await query(env, 'domains', [['workspaceId', 'EQUAL', d.workspaceId], ['websiteId', 'EQUAL', d.websiteId]])
    await commit(env, siblings.map((s) => ({ path: `domains/${s.id}`, data: { isPrimary: s.id === d.id } })))
    await syncRoutes(env, d.websiteId)
    await audit(env, user, d.workspaceId, 'domain.primary', d.hostname)
  }
  return json({ domain: await getDoc(env, `domains/${d.id}`), note: 'Republish the website to update canonical URLs and the sitemap.' })
}

/** Disconnect a hostname from the Worker and delete its record. DNS zones (and email records) are left untouched. */
export async function disconnectDomain(env: Env, d: Doc, deleteRecord: boolean) {
  await siteStore(env).delete([`routes/host/${d.hostname}.json`])
  if (cfConfigured(env)) {
    if (d.method === 'saas-cname') await deleteCustomHostname(env, d.hostname).catch((e) => console.warn(e))
    else await detachWorkerDomain(env, d.hostname).catch((e) => console.warn(e))
  }
  const writes: Write[] = []
  if (deleteRecord) writes.push({ path: `domains/${d.id}`, delete: true })
  if (d.websiteId) {
    const site = await getDoc(env, `websites/${d.websiteId}`)
    if (site?.primaryDomainId === d.id) writes.push({ path: `websites/${d.websiteId}`, data: { primaryDomainId: null, primaryHostname: null } })
  }
  if (writes.length) await commit(env, writes)
  if (d.websiteId) await syncRoutes(env, d.websiteId).catch(() => {})
}

export async function removeDomain(env: Env, user: AuthUser, id: string): Promise<Response> {
  const d = await loadDomain(env, user, id, 'owner')
  await disconnectDomain(env, d, true)
  await audit(env, user, d.workspaceId, 'domain.remove', d.hostname)
  return json({ ok: true })
}

/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Env } from './env'
import { HttpError } from './http'

export const cfConfigured = (env: Env) => !!(env.CLOUDFLARE_API_TOKEN && env.CLOUDFLARE_ACCOUNT_ID)

export async function cf<T = any>(env: Env, path: string, init: RequestInit = {}): Promise<T> {
  if (!cfConfigured(env)) throw new HttpError(503, 'Cloudflare API is not configured on the Worker (CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID).', 'cloudflare_not_configured')
  const res = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${env.CLOUDFLARE_API_TOKEN}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  })
  const body = (await res.json().catch(() => ({}))) as any
  if (!res.ok || body.success === false) {
    const errs = (body.errors || []).map((e: any) => `${e.message}${e.code ? ` (${e.code})` : ''}`).join('; ')
    throw new HttpError(res.status >= 500 ? 502 : 400, `Cloudflare API: ${errs || res.statusText}`, 'cloudflare_error', body.errors)
  }
  return body.result as T
}

export type Zone = { id: string; name: string; status: string; name_servers: string[] }

export async function findZone(env: Env, apex: string): Promise<Zone | null> {
  const zones = await cf<Zone[]>(env, `/zones?name=${encodeURIComponent(apex)}&account.id=${env.CLOUDFLARE_ACCOUNT_ID}`)
  return zones[0] || null
}

export async function createZone(env: Env, apex: string): Promise<Zone> {
  const zone = await cf<Zone>(env, '/zones', { method: 'POST', body: JSON.stringify({ name: apex, account: { id: env.CLOUDFLARE_ACCOUNT_ID }, type: 'full' }) })
  // Ask Cloudflare to scan the current (Bluehost) DNS so existing records — including email — are imported.
  await cf(env, `/zones/${zone.id}/dns_records/scan`, { method: 'POST' }).catch((e) => console.warn('DNS scan failed', e))
  return zone
}

export type CfDnsRecord = { id: string; type: string; name: string; content: string; priority?: number; proxied?: boolean }
export const listDnsRecords = (env: Env, zoneId: string) => cf<CfDnsRecord[]>(env, `/zones/${zoneId}/dns_records?per_page=500`)

type WorkerDomain = { id: string; hostname: string; service: string; zone_id: string }

export async function findWorkerDomain(env: Env, hostname: string): Promise<WorkerDomain | null> {
  const list = await cf<WorkerDomain[]>(env, `/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/workers/domains?hostname=${encodeURIComponent(hostname)}`)
  return list.find((d) => d.hostname === hostname) || null
}

/**
 * Attach a hostname to this Worker (Workers Custom Domains). Cloudflare creates the DNS record and an
 * edge certificate. Fails if a conflicting A/AAAA/CNAME record exists unless the caller approved replacing it.
 */
export async function attachWorkerDomain(env: Env, zoneId: string, hostname: string, overrideExisting: boolean): Promise<WorkerDomain> {
  const existing = await findWorkerDomain(env, hostname)
  if (existing) {
    if (existing.service !== env.WORKER_SCRIPT_NAME) throw new HttpError(409, `${hostname} is already attached to another Worker (${existing.service}) in this Cloudflare account.`)
    return existing
  }
  const records = await listDnsRecords(env, zoneId)
  const conflicts = records.filter((r) => r.name === hostname && ['A', 'AAAA', 'CNAME'].includes(r.type))
  if (conflicts.length && !overrideExisting) {
    throw new HttpError(
      409,
      `Cloudflare already has ${conflicts.map((c) => `${c.type} ${c.name} → ${c.content}`).join(', ')}. That record currently serves ${hostname} (probably your old Bluehost site). Connecting replaces it; email (MX/TXT) records are never touched.`,
      'dns_conflict',
      conflicts,
    )
  }
  for (const c of conflicts) await cf(env, `/zones/${zoneId}/dns_records/${c.id}`, { method: 'DELETE' })
  return cf<WorkerDomain>(env, `/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/workers/domains`, {
    method: 'PUT',
    body: JSON.stringify({ environment: 'production', hostname, service: env.WORKER_SCRIPT_NAME, zone_id: zoneId }),
  })
}

export async function detachWorkerDomain(env: Env, hostname: string) {
  const d = await findWorkerDomain(env, hostname)
  if (d && d.service === env.WORKER_SCRIPT_NAME) await cf(env, `/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/workers/domains/${d.id}`, { method: 'DELETE' })
}

export async function certificateStatus(env: Env, zoneId: string, hostname: string): Promise<'active' | 'pending' | 'unknown'> {
  try {
    const packs = await cf<{ status: string; hosts: string[] }[]>(env, `/zones/${zoneId}/ssl/certificate_packs?status=all`)
    const covering = packs.filter((p) => p.hosts.some((h) => h === hostname || (h.startsWith('*.') && hostname.endsWith(h.slice(1)) && hostname.split('.').length === h.split('.').length)))
    if (covering.some((p) => p.status === 'active')) return 'active'
    return covering.length ? 'pending' : 'pending'
  } catch {
    return 'unknown'
  }
}

/* ------------------------------------------------ Cloudflare for SaaS (CNAME from external DNS) */

export type CustomHostname = {
  id: string
  hostname: string
  status: string
  ssl: { status: string; validation_records?: { txt_name?: string; txt_value?: string; http_url?: string }[] }
  ownership_verification?: { type: string; name: string; value: string }
  verification_errors?: string[]
}

export async function getCustomHostname(env: Env, hostname: string): Promise<CustomHostname | null> {
  const list = await cf<CustomHostname[]>(env, `/zones/${env.SAAS_ZONE_ID}/custom_hostnames?hostname=${encodeURIComponent(hostname)}`)
  return list[0] || null
}

/**
 * HTTP validation: once the customer's CNAME points at SAAS_CNAME_TARGET, Cloudflare verifies ownership and
 * issues the certificate on its own, so the customer only ever has to add that one record. The TXT records
 * Cloudflare also returns are shown as an optional backup.
 */
export async function createCustomHostname(env: Env, hostname: string): Promise<CustomHostname> {
  return (await getCustomHostname(env, hostname)) || cf<CustomHostname>(env, `/zones/${env.SAAS_ZONE_ID}/custom_hostnames`, { method: 'POST', body: JSON.stringify({ hostname, ssl: { method: 'http', type: 'dv', settings: { min_tls_version: '1.2' } } }) })
}

/** Ask Cloudflare to re-check a pending custom hostname now (same settings, so nothing changes). */
export async function recheckCustomHostname(env: Env, ch: CustomHostname) {
  await cf(env, `/zones/${env.SAAS_ZONE_ID}/custom_hostnames/${ch.id}`, { method: 'PATCH', body: JSON.stringify({ ssl: { method: 'http', type: 'dv', settings: { min_tls_version: '1.2' } } }) }).catch((e) => console.warn('custom hostname recheck failed', e))
}

export async function deleteCustomHostname(env: Env, hostname: string) {
  const ch = await getCustomHostname(env, hostname)
  if (ch) await cf(env, `/zones/${env.SAAS_ZONE_ID}/custom_hostnames/${ch.id}`, { method: 'DELETE' })
}

/* ------------------------------------------------ public DNS lookups (DNS-over-HTTPS) */

export async function dohLookup(name: string, type: string): Promise<string[]> {
  try {
    const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`, { headers: { Accept: 'application/dns-json' } })
    if (!res.ok) return []
    const body = (await res.json()) as { Answer?: { type: number; data: string }[] }
    const code: Record<string, number> = { A: 1, NS: 2, CNAME: 5, MX: 15, TXT: 16, AAAA: 28 }
    return (body.Answer || []).filter((a) => a.type === code[type]).map((a) => a.data.replace(/\.$/, '').replace(/^"|"$/g, '').replace(/" "/g, ''))
  } catch {
    return []
  }
}

/** Read-only checks that the API token works and has the scopes domain connecting needs. */
export async function checkCloudflare(env: Env) {
  const results: { check: string; ok: boolean; detail: string }[] = []
  const run = async (check: string, fn: () => Promise<string>) => {
    try {
      results.push({ check, ok: true, detail: await fn() })
    } catch (e) {
      results.push({ check, ok: false, detail: e instanceof Error ? e.message : String(e) })
    }
  }
  if (!cfConfigured(env)) return { configured: false, results }
  await run('Token is valid', async () => {
    try {
      const r = await cf<{ status: string }>(env, `/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/tokens/verify`)
      return `account token, ${r.status}`
    } catch {
      const r = await cf<{ status: string }>(env, '/user/tokens/verify')
      return `user token, ${r.status}`
    }
  })
  let zones: Zone[] = []
  await run('Can read domains (Zone: Read)', async () => {
    zones = await cf<Zone[]>(env, `/zones?account.id=${env.CLOUDFLARE_ACCOUNT_ID}&per_page=50`)
    return zones.length ? zones.map((z) => `${z.name} (${z.status})`).join(', ') : 'no domains on the account yet'
  })
  await run('Can read Worker custom domains (Workers Scripts)', async () => {
    const d = await cf<{ hostname: string }[]>(env, `/accounts/${env.CLOUDFLARE_ACCOUNT_ID}/workers/domains`)
    return d.length ? d.map((x) => x.hostname).join(', ') : 'none attached yet'
  })
  if (zones[0]) {
    await run(`Can read DNS records (DNS) on ${zones[0].name}`, async () => `${(await listDnsRecords(env, zones[0].id)).length} records`)
    await run(`Can read certificates (SSL and Certificates) on ${zones[0].name}`, async () => {
      const p = await cf<unknown[]>(env, `/zones/${zones[0].id}/ssl/certificate_packs?status=all`)
      return `${p.length} certificate packs`
    })
  }
  return { configured: true, results, note: 'Edit permissions (create zone, attach domain, edit DNS) can only be confirmed by actually connecting a domain.' }
}

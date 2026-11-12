import { appliesTo, mailchimpDc, validHookUrl, type FormIntegrations, type IntegrationKind, type MaskedIntegrations } from '../../src/shared/integrations'
import type { FormFieldDef } from '../../src/shared/types'
import type { AuthUser } from './auth'
import { audit, loadWebsiteFor } from './authz'
import type { Env } from './env'
import { getDoc, setDoc, updateDoc } from './firestore'
import { hmac, HttpError, json, readJson } from './http'

/**
 * Form integrations. Config (including secrets) is stored in the server-only Firestore document
 * integrations/{websiteId}; the browser only ever sees masked values.
 */

const cache = new Map<string, { v: FormIntegrations; at: number }>()
export async function loadIntegrations(env: Env, websiteId: string, fresh = false): Promise<FormIntegrations> {
  const hit = cache.get(websiteId)
  if (!fresh && hit && Date.now() - hit.at < 30_000) return hit.v
  const doc = await getDoc(env, `integrations/${websiteId}`)
  const v = ((doc?.config as FormIntegrations) || {}) as FormIntegrations
  cache.set(websiteId, { v, at: Date.now() })
  return v
}

const tail = (s?: string) => (s ? `••••${s.slice(-4)}` : undefined)

export function mask(cfg: FormIntegrations): MaskedIntegrations {
  const out: MaskedIntegrations = {}
  if (cfg.mailchimp) {
    const { apiKey, ...rest } = cfg.mailchimp
    out.mailchimp = { ...rest, configured: !!apiKey, hint: tail(apiKey) }
  }
  if (cfg.webhook) {
    const { secret, ...rest } = cfg.webhook
    out.webhook = { ...rest, configured: !!cfg.webhook.url, hint: secret ? 'signing secret set' : undefined }
  }
  for (const k of ['slack', 'discord'] as const) {
    const c = cfg[k]
    if (c) out[k] = { enabled: c.enabled, formIds: c.formIds, configured: !!c.url, hint: tail(c.url) }
  }
  return out
}

/* ------------------------------------------------------------------ API */

export async function getIntegrations(env: Env, user: AuthUser, websiteId: string) {
  await loadWebsiteFor(env, user, websiteId, 'admin')
  return json(mask(await loadIntegrations(env, websiteId, true)))
}

type Patch = { [K in IntegrationKind]?: Partial<NonNullable<FormIntegrations[K]>> | null }

export async function saveIntegrations(req: Request, env: Env, user: AuthUser, websiteId: string) {
  const { site } = await loadWebsiteFor(env, user, websiteId, 'admin')
  const patch = await readJson<Patch>(req)
  const cur = await loadIntegrations(env, websiteId, true)
  const next: FormIntegrations = { ...cur }
  const ids = (v: unknown) => (Array.isArray(v) ? v.map(String).filter((x) => /^[\w-]{1,80}$/.test(x)).slice(0, 100) : undefined)

  if ('mailchimp' in patch) {
    const p = patch.mailchimp
    if (p === null) delete next.mailchimp
    else if (p) {
      const apiKey = typeof p.apiKey === 'string' && p.apiKey.trim() ? p.apiKey.trim() : cur.mailchimp?.apiKey || ''
      if (apiKey && !mailchimpDc(apiKey)) throw new HttpError(400, 'That does not look like a Mailchimp API key (it ends with something like “-us21”).')
      const listId = String(p.listId ?? cur.mailchimp?.listId ?? '').trim()
      if (listId && !/^[a-z0-9]{6,20}$/i.test(listId)) throw new HttpError(400, 'Invalid Mailchimp audience ID.')
      const enabled = !!(p.enabled ?? cur.mailchimp?.enabled)
      if (enabled && (!apiKey || !listId)) throw new HttpError(400, 'Mailchimp needs an API key and an audience before it can be turned on.')
      next.mailchimp = {
        enabled,
        apiKey,
        listId,
        listName: String(p.listName ?? cur.mailchimp?.listName ?? '').slice(0, 120),
        doubleOptIn: p.doubleOptIn ?? cur.mailchimp?.doubleOptIn ?? true,
        tags: String(p.tags ?? cur.mailchimp?.tags ?? '').slice(0, 300),
        formIds: ids(p.formIds) ?? cur.mailchimp?.formIds ?? [],
      }
    }
  }
  for (const kind of ['webhook', 'slack', 'discord'] as const) {
    if (!(kind in patch)) continue
    const p = patch[kind] as Partial<{ enabled: boolean; url: string; secret: string; formIds: string[] }> | null
    if (p === null) {
      delete next[kind]
      continue
    }
    if (!p) continue
    const prev = cur[kind] as { url?: string; secret?: string; enabled?: boolean; formIds?: string[] } | undefined
    const url = typeof p.url === 'string' && p.url.trim() ? p.url.trim() : prev?.url || ''
    if (url && !validHookUrl(kind, url))
      throw new HttpError(400, kind === 'slack' ? 'Use a Slack incoming-webhook URL (https://hooks.slack.com/services/…).' : kind === 'discord' ? 'Use a Discord webhook URL (https://discord.com/api/webhooks/…).' : 'Webhook URLs must be public https:// addresses.')
    const enabled = !!(p.enabled ?? prev?.enabled)
    if (enabled && !url) throw new HttpError(400, 'Add a URL before turning this on.')
    const entry = { enabled, url, formIds: ids(p.formIds) ?? prev?.formIds ?? [] }
    next[kind] = kind === 'webhook' ? { ...entry, secret: p.secret === '' ? undefined : (p.secret ?? prev?.secret)?.slice(0, 200) } : entry
  }
  await setDoc(env, `integrations/${websiteId}`, { websiteId, workspaceId: site.workspaceId, config: JSON.parse(JSON.stringify(next)), updatedAt: new Date().toISOString(), updatedBy: user.uid })
  cache.delete(websiteId)
  await audit(env, user, String(site.workspaceId), 'integrations.update', websiteId, { kinds: Object.keys(patch) })
  return json(mask(next))
}

/** List Mailchimp audiences for a key (the saved one when none is given). */
export async function mailchimpLists(req: Request, env: Env, user: AuthUser, websiteId: string) {
  await loadWebsiteFor(env, user, websiteId, 'admin')
  const body = await readJson<{ apiKey?: string }>(req)
  const key = body.apiKey?.trim() || (await loadIntegrations(env, websiteId, true)).mailchimp?.apiKey
  if (!key) throw new HttpError(400, 'Enter your Mailchimp API key first.')
  const dc = mailchimpDc(key)
  if (!dc) throw new HttpError(400, 'That does not look like a Mailchimp API key (it ends with something like “-us21”).')
  const res = await fetch(`https://${dc}.api.mailchimp.com/3.0/lists?count=100&fields=lists.id,lists.name,lists.stats.member_count`, { headers: { Authorization: `Basic ${btoa(`lps:${key}`)}` } })
  const data = (await res.json().catch(() => ({}))) as { lists?: { id: string; name: string; stats?: { member_count?: number } }[]; detail?: string }
  if (!res.ok) throw new HttpError(400, `Mailchimp: ${data.detail || res.status}`)
  return json({ lists: (data.lists || []).map((l) => ({ id: l.id, name: l.name, members: l.stats?.member_count ?? 0 })) })
}

export async function testIntegration(req: Request, env: Env, user: AuthUser, websiteId: string) {
  const { site } = await loadWebsiteFor(env, user, websiteId, 'admin')
  const { kind } = await readJson<{ kind: IntegrationKind }>(req)
  const cfg = await loadIntegrations(env, websiteId, true)
  const sample: Submission = {
    formId: 'test',
    formName: 'Test submission',
    siteName: String(site.name || 'Website'),
    pagePath: '/',
    fields: [
      { name: 'name', label: 'Name', type: 'text' },
      { name: 'email', label: 'Email', type: 'email' },
      { name: 'message', label: 'Message', type: 'textarea' },
    ],
    data: { name: 'Test Person', email: user.email || 'test@example.com', message: 'This is a test from LaFon Page Studio.' },
    submittedAt: new Date().toISOString(),
  }
  if (kind === 'mailchimp') {
    if (!cfg.mailchimp?.apiKey || !cfg.mailchimp.listId) throw new HttpError(400, 'Save an API key and audience first.')
    // Checking the audience is enough: we never add a fake contact to a real list.
    const dc = mailchimpDc(cfg.mailchimp.apiKey)!
    const res = await fetch(`https://${dc}.api.mailchimp.com/3.0/lists/${cfg.mailchimp.listId}?fields=name`, { headers: { Authorization: `Basic ${btoa(`lps:${cfg.mailchimp.apiKey}`)}` } })
    const d = (await res.json().catch(() => ({}))) as { name?: string; detail?: string }
    if (!res.ok) throw new HttpError(400, `Mailchimp: ${d.detail || res.status}`)
    return json({ ok: true, message: `Connected to the “${d.name}” audience.` })
  }
  const target = cfg[kind] as { url?: string } | undefined
  if (!target?.url) throw new HttpError(400, 'Save a URL first.')
  const result = await deliverOne(kind, cfg, sample)
  if (result !== 'ok') throw new HttpError(400, result)
  return json({ ok: true, message: 'Test sent.' })
}

/* ------------------------------------------------------------------ delivery */

export type Submission = {
  formId: string
  formName: string
  siteName: string
  pagePath: string
  fields: FormFieldDef[]
  data: Record<string, string | boolean>
  submittedAt: string
}

function emailOf(s: Submission): string | null {
  const f = s.fields.find((x) => x.type === 'email' && typeof s.data[x.name] === 'string' && s.data[x.name])
  return f ? String(s.data[f.name]).toLowerCase() : null
}

function nameParts(s: Submission): { first: string; last: string } {
  const by = (re: RegExp) => {
    const f = s.fields.find((x) => re.test(x.name) || re.test(x.label))
    return f && typeof s.data[f.name] === 'string' ? String(s.data[f.name]) : ''
  }
  const first = by(/^first.?name$/i)
  const last = by(/^last.?name$|^surname$/i)
  if (first || last) return { first, last }
  const full = by(/^(full.?)?name$/i).trim()
  const i = full.indexOf(' ')
  return i > 0 ? { first: full.slice(0, i), last: full.slice(i + 1) } : { first: full, last: '' }
}

function lines(s: Submission): string {
  return s.fields
    .filter((f) => s.data[f.name] !== undefined && s.data[f.name] !== '')
    .map((f) => `${f.label}: ${typeof s.data[f.name] === 'boolean' ? (s.data[f.name] ? 'Yes' : 'No') : s.data[f.name]}`)
    .join('\n')
}

async function md5(s: string) {
  const d = await crypto.subtle.digest('MD5', new TextEncoder().encode(s))
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

async function post(url: string, body: unknown, headers: Record<string, string> = {}): Promise<string> {
  const text = JSON.stringify(body)
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'LaFonPageStudio/1.0', ...headers }, body: text, signal: AbortSignal.timeout(10_000) })
  return res.ok ? 'ok' : `HTTP ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`
}

async function deliverOne(kind: IntegrationKind, cfg: FormIntegrations, s: Submission): Promise<string> {
  try {
    if (kind === 'mailchimp') {
      const mc = cfg.mailchimp!
      const email = emailOf(s)
      if (!email) return 'skipped: no email field'
      const dc = mailchimpDc(mc.apiKey)
      if (!dc) return 'invalid API key'
      const auth = { Authorization: `Basic ${btoa(`lps:${mc.apiKey}`)}` }
      const base = `https://${dc}.api.mailchimp.com/3.0/lists/${mc.listId}/members/${await md5(email)}`
      const { first, last } = nameParts(s)
      const merge: Record<string, string> = {}
      if (first) merge.FNAME = first.slice(0, 100)
      if (last) merge.LNAME = last.slice(0, 100)
      const res = await fetch(base, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', ...auth },
        body: JSON.stringify({ email_address: email, status_if_new: mc.doubleOptIn ? 'pending' : 'subscribed', merge_fields: merge }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { detail?: string; title?: string }
        // Unknown merge fields are a setup choice, not a failure worth losing the contact over.
        if (res.status === 400 && /merge/i.test(d.detail || '')) {
          const retry = await fetch(base, { method: 'PUT', headers: { 'Content-Type': 'application/json', ...auth }, body: JSON.stringify({ email_address: email, status_if_new: mc.doubleOptIn ? 'pending' : 'subscribed' }) })
          if (!retry.ok) return `Mailchimp ${retry.status}`
        } else return `Mailchimp ${res.status}: ${d.detail || d.title || ''}`.trim()
      }
      const tags = [...new Set([...(mc.tags || '').split(','), s.formName].map((t) => t.trim()).filter(Boolean))].slice(0, 10)
      if (tags.length) await post(`${base}/tags`, { tags: tags.map((name) => ({ name: name.slice(0, 100), status: 'active' })) }, auth)
      return 'ok'
    }
    if (kind === 'webhook') {
      const w = cfg.webhook!
      const payload = { event: 'form.submitted', site: s.siteName, form: { id: s.formId, name: s.formName }, page: s.pagePath, submittedAt: s.submittedAt, data: s.data, fields: s.fields.map((f) => ({ name: f.name, label: f.label, type: f.type })) }
      const headers: Record<string, string> = {}
      if (w.secret) headers['X-LPS-Signature'] = `sha256=${await hmac(w.secret, JSON.stringify(payload))}`
      return await post(w.url, payload, headers)
    }
    if (kind === 'slack') {
      const text = `*New “${s.formName}” submission* on ${s.siteName} (${s.pagePath})\n${lines(s)}`
      return await post(cfg.slack!.url, { text: text.slice(0, 3500) })
    }
    if (kind === 'discord') {
      const text = `**New “${s.formName}” submission** on ${s.siteName} (${s.pagePath})\n${lines(s)}`
      return await post(cfg.discord!.url, { content: text.slice(0, 1900), allowed_mentions: { parse: [] } })
    }
    return 'unknown integration'
  } catch (e) {
    return e instanceof Error ? e.message : String(e)
  }
}

/** Run every enabled integration for a submission and record the outcome on it. Never throws. */
export async function deliverSubmission(env: Env, websiteId: string, submissionId: string, s: Submission): Promise<void> {
  try {
    const cfg = await loadIntegrations(env, websiteId)
    const kinds = (Object.keys(cfg) as IntegrationKind[]).filter((k) => cfg[k]?.enabled && appliesTo(cfg[k], s.formId))
    if (!kinds.length) return
    const results = await Promise.all(kinds.map(async (k) => [k, await deliverOne(k, cfg, s)] as const))
    await updateDoc(env, `formSubmissions/${submissionId}`, { integrations: Object.fromEntries(results) }).catch(() => {})
    for (const [k, r] of results) if (r !== 'ok' && !r.startsWith('skipped')) console.warn(`integration ${k} failed for ${websiteId}: ${r}`)
  } catch (e) {
    console.warn('integrations', e)
  }
}

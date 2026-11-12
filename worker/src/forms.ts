import type { Env } from './env'
import { commit, SERVER_TIME } from './firestore'
import { escapeHtml, randomId } from './http'
import { deliverSubmission } from './integrations'
import type { Manifest } from './storage'
import type { SiteContext } from './serve'

const EMAIL_RE = /^[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]{2,}$/

function errorPage(errors: string[], back: string, status = 400) {
  return new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Please check the form</title><body style="font-family:system-ui;max-width:520px;margin:12vh auto;padding:0 20px;color:#111"><h1 style="font-size:22px">Please check the form</h1><ul>${errors.map((e) => `<li>${escapeHtml(e)}</li>`).join('')}</ul><p><a href="${escapeHtml(back)}">← Go back and try again</a></p></body>`,
    { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } },
  )
}

/** Public form endpoint for published sites: rate-limited, honeypot-protected, validated against the published schema. */
export async function handleFormSubmit(req: Request, env: Env, ctx: ExecutionContext, site: SiteContext, manifest: Manifest): Promise<Response> {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 })
  const url = new URL(req.url)
  const formId = decodeURIComponent(site.path.slice('/_forms/'.length)).split('/')[0]
  const def = manifest.forms[formId]
  const pagePath = (url.searchParams.get('page') || def?.pagePath || '/').replace(/[^a-zA-Z0-9/_-]/g, '')
  const back = `${site.siteRoot.replace(/\/$/, '')}${pagePath}`
  if (!def) return new Response('Unknown form', { status: 404 })
  const wantsJson = (req.headers.get('Accept') || '').includes('application/json')

  const ip = req.headers.get('CF-Connecting-IP') || 'local'
  if (env.FORM_LIMITER) {
    const { success } = await env.FORM_LIMITER.limit({ key: `${ip}|${manifest.websiteId}` })
    if (!success) return wantsJson ? Response.json({ error: 'Too many submissions' }, { status: 429 }) : errorPage(['Too many submissions from your connection. Please wait a minute.'], back, 429)
  }
  if (Number(req.headers.get('Content-Length') || 0) > 64 * 1024) return errorPage(['The submission is too large.'], back)
  const type = req.headers.get('Content-Type') || ''
  if (!/application\/x-www-form-urlencoded|multipart\/form-data/.test(type)) return new Response('Unsupported content type', { status: 415 })
  const form = await req.formData().catch(() => null)
  if (!form) return errorPage(['The submission could not be read.'], back)

  const honeypot = String(form.get('_hp') || '')
  const data: Record<string, string | boolean> = {}
  const errors: string[] = []
  for (const f of def.fields) {
    const raw = form.get(f.name)
    const value = typeof raw === 'string' ? raw.trim() : ''
    if (f.type === 'checkbox') {
      data[f.name] = value === 'yes'
      if (f.required && value !== 'yes') errors.push(`${f.label} is required.`)
      continue
    }
    const max = f.type === 'textarea' ? 5000 : 500
    if (f.required && !value) errors.push(`${f.label} is required.`)
    if (value.length > max) errors.push(`${f.label} is too long.`)
    if (value && f.type === 'email' && !EMAIL_RE.test(value)) errors.push(`${f.label} must be a valid email address.`)
    if (value && f.type === 'number' && !/^-?\d+(\.\d+)?$/.test(value)) errors.push(`${f.label} must be a number.`)
    if (value && f.type === 'url' && !/^https?:\/\/\S+$/.test(value)) errors.push(`${f.label} must be a URL starting with http(s)://`)
    if (value && f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(value)) errors.push(`${f.label} must be a date.`)
    if (value && f.type === 'time' && !/^\d{2}:\d{2}(:\d{2})?$/.test(value)) errors.push(`${f.label} must be a time.`)
    if (value && (f.type === 'select' || f.type === 'radio')) {
      const opts = String(f.options || '').split('\n').map((o) => o.trim()).filter(Boolean)
      if (!opts.includes(value)) errors.push(`${f.label} has an invalid choice.`)
    }
    if (value) data[f.name] = value.slice(0, max)
  }
  if (errors.length && !honeypot) return wantsJson ? Response.json({ errors }, { status: 400 }) : errorPage(errors, back)

  // Bots that fill the honeypot get the same success response, but the entry is filed as spam.
  const linkSpam = Object.values(data).filter((v) => typeof v === 'string' && /(https?:\/\/|www\.)/i.test(v)).length > 3
  const submissionId = randomId(12)
  const spam = !!honeypot || linkSpam
  await commit(env, [
    {
      path: `formSubmissions/${submissionId}`,
      mustNotExist: true,
      data: { formId, formName: def.name, websiteId: manifest.websiteId, workspaceId: manifest.workspaceId, pagePath, data, submittedAt: SERVER_TIME, status: spam ? 'spam' : 'new' },
    },
  ])
  // Mailchimp / webhooks / Slack / Discord run after the response so visitors never wait on them.
  if (!spam) ctx.waitUntil(deliverSubmission(env, manifest.websiteId, submissionId, { formId, formName: def.name, siteName: manifest.siteName, pagePath, fields: def.fields, data, submittedAt: new Date().toISOString() }))
  if (wantsJson) return Response.json({ ok: true })
  return new Response(null, { status: 303, headers: { Location: `${back}#form-${formId.replace(/[^a-zA-Z0-9_-]/g, '')}`, 'Cache-Control': 'no-store' } })
}

import type { AuthUser } from './auth'
import { loadWebsiteFor } from './authz'
import type { Env } from './env'
import { HttpError, json, readJson } from './http'
import { createConfig } from '../../src/shared/blocks'
import { aiSystemPrompt, parseAiReply } from '../../src/shared/ai'
import { hasRole } from '../../src/shared/types'

/**
 * AI page agent, backed by OpenRouter's free models only. The API key stays in the Worker secret
 * OPENROUTER_API_KEY; the browser never sees it. Only models priced at $0 are ever called.
 */

const config = createConfig()
type FreeModel = { id: string; name: string; context: number }
let modelCache: { at: number; list: FreeModel[] } | null = null

// Preferred order when the user does not pick: strong instruction-followers first (checked Nov 2026),
// then any other free model, with small/"mini" models last. The free lineup changes often.
const PREFERENCE = ['nvidia/nemotron-3-ultra', 'baidu/ernie', 'google/gemma-4-31b', 'deepseek/', 'qwen/qwen3', 'meta-llama/llama-3.3-70b', 'openai/gpt-oss', 'google/gemma', 'dots-studio/', 'nvidia/nemotron-3.5-super', 'mistralai/']
const SMALL = /(\b|-)(\d(\.\d)?b|nano|mini|small|lightning|flint)(\b|-|:)/i
const rank = (id: string) => {
  const i = PREFERENCE.findIndex((p) => id.startsWith(p))
  return (i < 0 ? PREFERENCE.length : i) + (SMALL.test(id) ? 100 : 0)
}
// Free endpoints that only work inside listed "agentic harness" apps.
const BLOCKED = /^thinkingmachines\//

export async function freeModels(): Promise<FreeModel[]> {
  if (modelCache && Date.now() - modelCache.at < 60 * 60 * 1000) return modelCache.list
  const res = await fetch('https://openrouter.ai/api/v1/models', { headers: { Accept: 'application/json' } })
  if (!res.ok) {
    if (modelCache) return modelCache.list
    throw new HttpError(502, `Couldn’t load the model list from OpenRouter (${res.status})`)
  }
  const body = (await res.json()) as { data?: any[] }
  const list = (body.data || [])
    .filter((m) => {
      const p = m.pricing || {}
      const free = Number(p.prompt) === 0 && Number(p.completion) === 0 && Number(p.request || 0) === 0
      const text = !m.architecture?.output_modalities || m.architecture.output_modalities.includes('text')
      return free && text && String(m.id).endsWith(':free') && !BLOCKED.test(String(m.id)) && (m.context_length || 0) >= 16000
    })
    .map((m) => ({ id: String(m.id), name: String(m.name || m.id).replace(/\s*\(free\)\s*$/i, ''), context: Number(m.context_length) || 0 }))
    .sort((a, b) => rank(a.id) - rank(b.id) || b.context - a.context)
  modelCache = { at: Date.now(), list }
  return list
}

export async function listModels(env: Env): Promise<Response> {
  return json({ configured: !!env.OPENROUTER_API_KEY, models: await freeModels() })
}

type ChatBody = {
  websiteId: string
  model?: string
  pageName?: string
  page: string
  selectedId?: string | null
  pages?: { id: string; name: string; slug: string }[]
  messages: { role: 'user' | 'assistant'; content: string }[]
}

export async function aiChat(req: Request, env: Env, user: AuthUser): Promise<Response> {
  if (!env.OPENROUTER_API_KEY) throw new HttpError(503, 'The AI assistant isn’t set up yet: add the OPENROUTER_API_KEY secret to the Worker.')
  const body = await readJson<ChatBody>(req, 200 * 1024)
  const { site, role } = await loadWebsiteFor(env, user, String(body.websiteId || ''), 'editor')
  if (env.AI_LIMITER) {
    const { success } = await env.AI_LIMITER.limit({ key: user.uid })
    if (!success) throw new HttpError(429, 'You’re sending requests quickly — wait a few seconds and try again.')
  }
  const messages = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-12)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 6000) }))
  if (!messages.length || messages[messages.length - 1].role !== 'user') throw new HttpError(400, 'Send a message')
  const pages = (Array.isArray(body.pages) ? body.pages : []).slice(0, 100).map((p) => ({ id: String(p.id).slice(0, 64), name: String(p.name).slice(0, 80), slug: String(p.slug || '').slice(0, 120) }))
  const system = aiSystemPrompt(config, { siteName: String(site.name || ''), pageName: String(body.pageName || 'this page').slice(0, 80), pages, canTheme: hasRole(role, 'admin') })
  const context = `Current page content (JSON, top to bottom):\n${String(body.page || '[]').slice(0, 60000)}\n\n${body.selectedId ? `The user has selected the item with id "${String(body.selectedId).slice(0, 80)}" — "this", "it" or "selected" refer to it.` : 'Nothing is selected.'}`

  const free = await freeModels()
  if (!free.length) throw new HttpError(503, 'OpenRouter has no free models available right now. Try again later.')
  const chosen = body.model && free.some((m) => m.id === body.model) ? body.model : null
  // Try the chosen model first, then fall back through other free models if it is busy or rate-limited.
  const order = [...new Set([...(chosen ? [chosen] : []), ...free.map((m) => m.id)])].slice(0, 4)
  let lastError = ''
  for (const model of order) {
    if (!model.endsWith(':free')) continue
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://lafondevpages.web.app',
        'X-Title': 'LaFon Page Studio',
      },
      body: JSON.stringify({
        model,
        temperature: 0.4,
        max_tokens: 6000,
        messages: [{ role: 'system', content: system }, { role: 'system', content: context }, ...messages],
      }),
    }).catch((e) => ({ ok: false, status: 0, text: async () => String(e) }) as unknown as Response)
    if (!res.ok) {
      lastError = `${model}: ${res.status} ${(await res.text()).slice(0, 200)}`
      continue
    }
    const data = (await res.json()) as any
    const text = String(data?.choices?.[0]?.message?.content || '')
    const parsed = parseAiReply(text)
    if (parsed) return json({ ...parsed, model, actions: parsed.actions.slice(0, 40) })
    if (text.trim() && !text.includes('"actions"')) return json({ reply: text.trim().slice(0, 4000), actions: [], model })
    lastError = `${model}: reply wasn’t valid JSON`
  }
  console.warn('AI chat failed', lastError)
  throw new HttpError(502, 'The free AI models are busy right now. Try again in a moment, or pick a different model.')
}

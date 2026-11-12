import { describe, expect, it } from 'vitest'
import { kvStore } from '../worker/src/storage'

/** Minimal in-memory stand-in for a Workers KV namespace. */
function fakeKV() {
  const m = new Map<string, { v: string; meta: unknown }>()
  return {
    m,
    async put(k: string, v: string, o?: { metadata?: unknown }) { m.set(k, { v, meta: o?.metadata }) },
    async get(k: string) { return m.has(k) ? m.get(k)!.v : null },
    async getWithMetadata(k: string) { const e = m.get(k); return { value: e ? new Response(e.v).body : null, metadata: e?.meta ?? null } },
    async delete(k: string) { m.delete(k) },
    async list({ prefix = '', cursor, limit = 1000 }: { prefix?: string; cursor?: string; limit?: number }) {
      const all = [...m.keys()].filter((k) => k.startsWith(prefix)).sort()
      const start = cursor ? Number(cursor) : 0
      const page = all.slice(start, start + limit)
      const done = start + limit >= all.length
      return { keys: page.map((name) => ({ name })), list_complete: done, cursor: done ? undefined : String(start + limit) }
    },
  }
}

describe('Workers KV site store', () => {
  it('stores files with content type and serves them back', async () => {
    const kv = fakeKV()
    const s = kvStore(kv as never)
    await s.put('sites/w/deploys/d1/index.html', '<h1>Hi</h1>', 'text/html; charset=utf-8')
    const f = await s.get('sites/w/deploys/d1/index.html')
    expect(f?.contentType).toBe('text/html; charset=utf-8')
    expect(f?.etag).toMatch(/^"[0-9a-f]{16}"$/)
    expect(await new Response(f!.body).text()).toBe('<h1>Hi</h1>')
    expect(await s.exists('sites/w/deploys/d1/index.html')).toBe(true)
    expect(await s.get('missing')).toBeNull()
  })
  it('lists deployment "folders" across pages, like R2 delimited listing', async () => {
    const kv = fakeKV()
    const s = kvStore(kv as never)
    for (const d of ['d1', 'd2', 'd3']) for (let i = 0; i < 700; i++) await kv.put(`sites/w/deploys/${d}/p${i}/index.html`, 'x')
    await kv.put('sites/w/current.json', '{}')
    const r = await s.list('sites/w/deploys/', '/')
    expect(r.prefixes.sort()).toEqual(['sites/w/deploys/d1/', 'sites/w/deploys/d2/', 'sites/w/deploys/d3/'])
    const all = await s.list('sites/w/deploys/d2/')
    expect(all.keys).toHaveLength(700)
    await s.delete(all.keys)
    expect((await s.list('sites/w/deploys/', '/')).prefixes).toHaveLength(2)
  })
})

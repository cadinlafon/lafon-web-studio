/* eslint-disable @typescript-eslint/no-explicit-any */
import { createUsePuck, useGetPuck } from '@puckeditor/core'
import { ArrowUp, Bot, Loader2, Sparkles, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useAuth } from '@/app/auth'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { cn, errorMessage } from '@/lib/utils'
import { updateWebsite } from '@/services/websites'
import { compactPage, type AiResult } from '@/shared/ai'
import type { PuckItem } from '@/shared/render'
import type { Website } from '@/shared/types'
import { useEditorEnv } from './context'
import { applyOps } from './aiApply'

const usePuck = createUsePuck()
type Msg = { role: 'user' | 'assistant'; content: string; applied?: number; model?: string; error?: boolean }
type FreeModel = { id: string; name: string; context: number }

// Conversations survive switching panels (per page, this browser tab only).
const threads = new Map<string, Msg[]>()

const SUGGESTIONS = [
  'Add a pricing section with three plans',
  'Rewrite the hero headline to be bolder',
  'Add an FAQ with 5 common questions',
  'Add a newsletter pop-up after 8 seconds',
  'Make the page feel more modern and spacious',
  'Change the color scheme to forest green',
]

/* ------------------------------------------------------------------ panel */

export function AiPanel({ site, pageId, pageName }: { site: Website | null; pageId: string; pageName: string }) {
  const { can } = useAuth()
  const { pages, readOnly } = useEditorEnv()
  const getPuck = useGetPuck()
  const history = usePuck((s) => s.history)
  const [msgs, setMsgs] = useState<Msg[]>(() => threads.get(pageId) || [])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [models, setModels] = useState<FreeModel[] | null>(null)
  const [configured, setConfigured] = useState(true)
  const [model, setModel] = useState(() => localStorage.getItem('lps-ai-model') || '')
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => void threads.set(pageId, msgs), [pageId, msgs])
  useEffect(() => listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' }), [msgs, busy])
  useEffect(() => {
    api<{ configured: boolean; models: FreeModel[] }>('/api/ai/models')
      .then((r) => (setModels(r.models), setConfigured(r.configured)))
      .catch(() => setModels([]))
  }, [])

  const send = async (text: string) => {
    const content = text.trim()
    if (!content || busy || !site) return
    const next: Msg[] = [...msgs, { role: 'user', content }]
    setMsgs(next)
    setInput('')
    setBusy(true)
    try {
      const puck = getPuck()
      const res = await api<AiResult & { model: string }>('/api/ai/chat', {
        method: 'POST',
        body: {
          websiteId: site.id,
          model: model || undefined,
          pageName,
          page: compactPage(puck.config, puck.appState.data.content as PuckItem[]),
          selectedId: (puck.selectedItem as any)?.props?.id || null,
          pages: pages.map((p) => ({ id: p.id, name: p.name, slug: p.slug })),
          messages: next.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content })),
        },
      })
      let applied = 0
      const notes: string[] = []
      if (res.actions?.length && !readOnly) {
        const fresh = getPuck()
        const out = applyOps(fresh.config, fresh.appState.data, res.actions)
        if (out.applied) fresh.dispatch({ type: 'setData', data: out.data })
        applied = out.applied
        if (out.skipped.length) notes.push(`Skipped: ${out.skipped.slice(0, 3).join('; ')}`)
        if (out.theme) {
          if (can('admin')) {
            await updateWebsite(site.id, { globalStyles: { ...site.globalStyles, ...out.theme } as any })
            applied++
            notes.push('Updated the website theme (publish to make it live).')
          } else notes.push('Theme changes need an admin.')
        }
      }
      setMsgs((m) => [...m, { role: 'assistant', content: [res.reply || (applied ? 'Done.' : 'I couldn’t make that change.'), ...notes].join('\n\n'), applied, model: res.model }])
    } catch (e) {
      setMsgs((m) => [...m, { role: 'assistant', content: errorMessage(e), error: true }])
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex h-[calc(100%-41px)] flex-col">
      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {!configured && <div className="rounded-lg border border-warning/40 bg-warning/10 p-2.5 text-[11px] text-warning">The AI assistant isn’t connected yet (missing OpenRouter key on the server).</div>}
        {msgs.length === 0 && (
          <div className="text-[12px] text-muted">
            <div className="mb-2 flex items-center gap-1.5 font-medium text-foreground">
              <Sparkles className="h-4 w-4 text-primary" /> Ask me to build or change anything
            </div>
            <p className="mb-3 leading-relaxed">I can add sections, write copy, restyle things, rearrange the page and change your theme. Select something on the canvas first to work on just that. Every change can be undone with ⌘Z.</p>
            <div className="flex flex-col gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button key={s} type="button" disabled={readOnly || busy} onClick={() => send(s)} className="rounded-md border border-border px-2.5 py-1.5 text-left text-[12px] hover:border-primary hover:text-foreground cursor-pointer disabled:opacity-50">
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[92%] whitespace-pre-wrap rounded-xl px-3 py-2 text-[12px] leading-relaxed', m.role === 'user' ? 'bg-primary text-white' : m.error ? 'border border-danger/40 bg-danger/10 text-danger' : 'bg-panel-2 text-foreground')}>
              {m.role === 'assistant' && !m.error && <Bot className="mb-1 h-3.5 w-3.5 text-primary" />}
              {m.content}
              {!!m.applied && (
                <div className="mt-2 flex items-center gap-2 border-t border-border pt-1.5 text-[11px] text-muted">
                  {m.applied} change{m.applied > 1 ? 's' : ''} applied
                  {i === msgs.length - 1 && history.hasPast && (
                    <button type="button" onClick={history.back} className="flex items-center gap-1 text-primary hover:underline cursor-pointer">
                      <Undo2 className="h-3 w-3" /> Undo
                    </button>
                  )}
                </div>
              )}
              {m.model && <div className="mt-1 text-[10px] text-subtle">{models?.find((x) => x.id === m.model)?.name || m.model}</div>}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex items-center gap-2 text-[12px] text-muted">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Working on it…
          </div>
        )}
      </div>
      <form
        className="border-t border-border p-2"
        onSubmit={(e) => {
          e.preventDefault()
          send(input)
        }}
      >
        <div className="flex items-end gap-1.5 rounded-lg border border-border bg-panel-2 p-1.5 focus-within:border-primary">
          <textarea
            value={input}
            disabled={readOnly}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                send(input)
              }
            }}
            rows={2}
            placeholder={readOnly ? 'View-only access' : 'Describe a change…'}
            className="max-h-32 min-h-[36px] flex-1 resize-none bg-transparent px-1 text-[12px] outline-none"
            aria-label="Message the AI assistant"
          />
          <Button type="submit" size="icon-sm" disabled={!input.trim() || busy || readOnly} aria-label="Send">
            <ArrowUp />
          </Button>
        </div>
        <select
          value={model}
          onChange={(e) => (setModel(e.target.value), localStorage.setItem('lps-ai-model', e.target.value))}
          className="mt-1.5 h-7 w-full rounded-md border border-border bg-panel-2 px-1.5 text-[11px] text-muted"
          aria-label="AI model"
        >
          <option value="">Auto — best free model</option>
          {(models || []).map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <p className="mt-1 text-[10px] text-subtle">Free models via OpenRouter. Free models can be slow or busy at peak times.</p>
      </form>
    </div>
  )
}

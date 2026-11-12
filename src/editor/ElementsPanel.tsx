/* eslint-disable @typescript-eslint/no-explicit-any */
import { Drawer, useGetPuck } from '@puckeditor/core'
import { Loader2, Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { cn, errorMessage } from '@/lib/utils'
import { svgDataUri } from '@/shared/blocks'
import { useEditorEnv } from './context'
import { GRADIENTS, ICON_SETS, LINES, SHAPES, type Element } from './elements-data'
import { addComponent, armInsert } from './inserts'

type Tab = 'shapes' | 'lines' | 'gradients' | 'icons' | 'photos'
const TABS: [Tab, string][] = [
  ['shapes', 'Shapes'],
  ['lines', 'Lines'],
  ['gradients', 'Gradients'],
  ['icons', 'Icons'],
  ['photos', 'Photos'],
]

const svgCache = new Map<string, string>()

/** Fetch SVGs for many Iconify icons with one request per icon set (cached). */
async function loadIcons(names: string[]): Promise<void> {
  const byPrefix = new Map<string, string[]>()
  for (const n of names) {
    if (svgCache.has(n)) continue
    const [prefix, icon] = n.split(':')
    if (!prefix || !icon) continue
    byPrefix.set(prefix, [...(byPrefix.get(prefix) || []), icon])
  }
  await Promise.all(
    [...byPrefix].map(async ([prefix, icons]) => {
      const res = await fetch(`https://api.iconify.design/${encodeURIComponent(prefix)}.json?icons=${icons.map(encodeURIComponent).join(',')}`)
      if (!res.ok) throw new Error(res.status === 429 ? 'Iconify is rate-limiting requests — wait a minute.' : `Iconify error ${res.status}`)
      const data = (await res.json()) as { icons?: Record<string, any>; aliases?: Record<string, { parent: string }>; width?: number; height?: number }
      for (const icon of icons) {
        const def = data.icons?.[icon] || data.icons?.[data.aliases?.[icon]?.parent || '']
        if (!def?.body) continue
        const w = def.width || data.width || 16
        const h = def.height || data.height || 16
        svgCache.set(`${prefix}:${icon}`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${def.left || 0} ${def.top || 0} ${w} ${h}">${def.body}</svg>`)
      }
    }),
  )
}

export function ElementsPanel() {
  const [tab, setTab] = useState<Tab>('shapes')
  const [q, setQ] = useState('')
  return (
    <div className="flex h-[calc(100%-41px)] flex-col">
      <div className="flex flex-wrap gap-1 border-b border-border p-2">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={cn('rounded-full px-2.5 py-1 text-[11px] cursor-pointer', tab === k ? 'bg-primary text-white' : 'bg-panel-2 text-muted hover:text-foreground')}>
            {label}
          </button>
        ))}
      </div>
      <label className="mx-2 mt-2 flex h-8 items-center gap-1.5 rounded-md border border-border bg-panel-2 px-2 focus-within:border-primary">
        <Search className="h-3.5 w-3.5 text-subtle" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === 'photos' ? 'Search free photos' : tab === 'icons' ? 'Search 200,000+ icons' : 'Filter elements'} className="h-full flex-1 bg-transparent text-[12px] outline-none" aria-label="Search elements" />
      </label>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {tab === 'shapes' && <LocalGrid items={SHAPES} q={q} />}
        {tab === 'lines' && <LocalGrid items={LINES} q={q} wide />}
        {tab === 'gradients' && <LocalGrid items={GRADIENTS} q={q} />}
        {tab === 'icons' && <IconsTab q={q} />}
        {tab === 'photos' && <PhotosTab q={q} />}
      </div>
      <p className="border-t border-border px-3 py-2 text-[10px] leading-relaxed text-subtle">Click to add after the selected item, or drag onto the page. Recolor and resize in the properties panel.</p>
    </div>
  )
}

function Tile({ title, type, props, preview, wide, index }: { title: string; type: string; props: () => Record<string, unknown> | Promise<Record<string, unknown>>; preview: React.ReactNode; wide?: boolean; index: number }) {
  const getPuck = useGetPuck()
  const { readOnly } = useEditorEnv()
  const [busy, setBusy] = useState(false)
  const add = async () => {
    if (readOnly) return
    setBusy(true)
    try {
      await addComponent(getPuck as any, type, props())
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div onPointerDownCapture={() => !readOnly && armInsert(type, props())} className={wide ? 'col-span-2' : undefined}>
      <Drawer.Item name={type} id={`el-${type}-${title}-${index}`} isDragDisabled={readOnly}>
        {() => (
          <button type="button" onClick={add} title={title} className={cn('relative flex w-full items-center justify-center overflow-hidden rounded-md border border-border bg-[#f4f4f5] p-2 hover:border-primary cursor-grab active:cursor-grabbing', wide ? 'h-14' : 'aspect-square')}>
            {preview}
            {busy && <Loader2 className="absolute h-4 w-4 animate-spin text-primary" />}
          </button>
        )}
      </Drawer.Item>
    </div>
  )
}

function LocalGrid({ items, q, wide }: { items: Element[]; q: string; wide?: boolean }) {
  const needle = q.trim().toLowerCase()
  const list = items.filter((e) => !needle || `${e.name} ${e.tags || ''}`.toLowerCase().includes(needle))
  if (!list.length) return <p className="p-2 text-[12px] text-muted">No matches.</p>
  return (
    <Drawer direction="horizontal">
      <div className="grid grid-cols-3 gap-1.5">
        {list.map((e, i) => (
          <Tile
            key={e.name}
            index={i}
            wide={wide}
            title={e.name}
            type="Graphic"
            props={() => ({ svg: e.svg, color: e.color || '#7c3aed', size: e.size || 120, alt: '' })}
            preview={<img src={svgDataUri(e.svg, '#6d28d9')} alt="" className="max-h-full max-w-full" draggable={false} />}
          />
        ))}
      </div>
    </Drawer>
  )
}

function useDebounced<T>(v: T, ms = 350) {
  const [d, setD] = useState(v)
  useEffect(() => {
    const t = setTimeout(() => setD(v), ms)
    return () => clearTimeout(t)
  }, [v, ms])
  return d
}

function IconsTab({ q }: { q: string }) {
  const [set, setSet] = useState(0)
  const [icons, setIcons] = useState<string[] | null>(null)
  const [error, setError] = useState('')
  const query = useDebounced(q.trim())
  const s = ICON_SETS[set]
  useEffect(() => {
    let cancel = false
    setIcons(null)
    setError('')
    const params = new URLSearchParams({ query: query || s.starter, limit: '96' })
    if (s.prefixes) params.set('prefixes', s.prefixes)
    fetch(`https://api.iconify.design/search?${params}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status === 429 ? 'Iconify is rate-limiting requests — wait a minute.' : `Iconify error ${r.status}`))))
      .then(async (j) => {
        const names: string[] = Array.isArray(j.icons) ? j.icons : []
        await loadIcons(names)
        if (!cancel) setIcons(names.filter((n) => svgCache.has(n)))
      })
      .catch((e) => !cancel && (setError(errorMessage(e)), setIcons([])))
    return () => {
      cancel = true
    }
  }, [query, s])
  return (
    <>
      <div className="mb-2 flex flex-wrap gap-1">
        {ICON_SETS.map((x, i) => (
          <button key={x.label} type="button" onClick={() => setSet(i)} className={cn('rounded-full border px-2 py-0.5 text-[10px] cursor-pointer', set === i ? 'border-primary bg-primary/20 text-foreground' : 'border-border text-muted hover:text-foreground')}>
            {x.label}
          </button>
        ))}
      </div>
      {!icons ? (
        <div className="flex justify-center p-6">
          <Loader2 className="h-4 w-4 animate-spin text-muted" />
        </div>
      ) : error ? (
        <p className="p-2 text-[12px] text-danger">Couldn’t reach Iconify: {error}</p>
      ) : !icons.length ? (
        <p className="p-2 text-[12px] text-muted">No icons match “{query}”.</p>
      ) : (
        <Drawer direction="horizontal">
          <div className="grid grid-cols-4 gap-1.5">
            {icons.map((name, i) => {
              const icon = name.split(':')[1] || name
              return (
                <Tile
                  key={name}
                  index={i}
                  title={name}
                  type="Graphic"
                  props={() => ({ svg: svgCache.get(name) || '', color: s.color ? '' : '#111827', size: 64, alt: icon.replace(/-/g, ' ') })}
                  preview={<img src={svgDataUri(svgCache.get(name), '#18181b')} alt="" className="h-7 w-7" draggable={false} />}
                />
              )
            })}
          </div>
        </Drawer>
      )}
      <p className="mt-2 text-[10px] text-subtle">Icons from Iconify. Check each set’s license before commercial use (most are MIT or Apache).</p>
    </>
  )
}

type Photo = { id: string; title?: string; url: string; thumbnail?: string; width?: number; height?: number; creator?: string; license: string; license_version?: string; foreign_landing_url?: string }

function PhotosTab({ q }: { q: string }) {
  const query = useDebounced(q.trim() || 'nature', 450)
  const [photos, setPhotos] = useState<Photo[] | null>(null)
  const [page, setPage] = useState(1)
  const [more, setMore] = useState(false)
  const [error, setError] = useState('')
  const lastQuery = useRef('')
  useEffect(() => {
    let cancel = false
    const fresh = lastQuery.current !== query
    lastQuery.current = query
    const pg = fresh ? 1 : page
    if (fresh) (setPhotos(null), setPage(1))
    setError('')
    // Anonymous Openverse requests allow up to 20 results per page.
    const url = `https://api.openverse.org/v1/images/?${new URLSearchParams({ q: query, page_size: '20', page: String(pg), license_type: 'commercial,modification', mature: 'false' })}`
    const get = (retry: boolean): Promise<Response> => fetch(url).then((r) => (r.status >= 500 && retry ? new Promise<Response>((ok) => setTimeout(() => ok(get(false)), 1500)) : r))
    get(true)
      .then((r) =>
        r.ok ? r.json() : Promise.reject(new Error(r.status === 429 ? 'Too many photo searches — wait a minute.' : r.status >= 500 ? 'Openverse (the free photo library) is slow or down right now. Try again in a minute.' : `Photo search failed (${r.status}).`)),
      )
      .then((j) => {
        if (cancel) return
        setPhotos((prev) => [...(fresh || !prev ? [] : prev), ...(j.results || [])])
        setMore((j.page || pg) < (j.page_count || 0))
      })
      .catch((e) => !cancel && (setError(errorMessage(e)), setPhotos((p) => p || [])))
    return () => {
      cancel = true
    }
  }, [query, page])
  const credit = (p: Photo) => {
    const lic = p.license === 'cc0' ? 'CC0' : p.license === 'pdm' ? 'Public domain' : `CC ${p.license.toUpperCase()} ${p.license_version || ''}`.trim()
    return `${p.title ? `“${p.title.slice(0, 60)}” ` : ''}by ${p.creator || 'unknown'} · ${lic}`
  }
  const list = useMemo(() => photos || [], [photos])
  return (
    <>
      {error && <p className="mb-2 text-[12px] text-danger">{error}</p>}
      {!photos ? (
        <div className="flex justify-center p-6">
          <Loader2 className="h-4 w-4 animate-spin text-muted" />
        </div>
      ) : !list.length ? (
        <p className="p-2 text-[12px] text-muted">No photos found.</p>
      ) : (
        <Drawer direction="horizontal">
          <div className="grid grid-cols-2 gap-1.5">
            {list.map((p, i) => (
              <Tile
                key={p.id}
                index={i}
                title={credit(p)}
                type="Image"
                props={() => ({ src: { url: p.url, alt: p.title || '', width: p.width, height: p.height }, alt: p.title || '', caption: p.license === 'cc0' || p.license === 'pdm' ? '' : credit(p) })}
                preview={<img src={p.thumbnail || p.url} alt={p.title || ''} loading="lazy" className="absolute inset-0 h-full w-full object-cover" draggable={false} />}
              />
            ))}
          </div>
        </Drawer>
      )}
      {more && photos && (
        <button type="button" onClick={() => setPage((n) => n + 1)} className="mt-2 w-full rounded-md border border-dashed border-border py-1.5 text-[11px] text-muted hover:text-foreground cursor-pointer">
          Load more
        </button>
      )}
      <p className="mt-2 text-[10px] leading-relaxed text-subtle">Free photos from Openverse, filtered to licenses that allow commercial use. Credits are added as the caption when the license asks for attribution.</p>
    </>
  )
}

/* eslint-disable @typescript-eslint/no-explicit-any */
import { createUsePuck, Drawer, Puck, registerOverlayPortal, useGetPuck, type Data, type Overrides, type PuckAction } from '@puckeditor/core'
import '@puckeditor/core/puck.css'
import {
  ArrowLeft, Blocks, Check, ChevronDown, ChevronsDownUp, ChevronsUpDown, Cloud, CloudOff, Eye, FileText, Group, History, Home, Image as ImageIcon, Layers, Loader2, Package, PenTool, Plus, Redo2, Rocket, Save, Shapes, Snowflake, Sparkles, Type, Undo2, Ungroup, X,
} from 'lucide-react'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '@/app/auth'
import { DeviceToggle, SitePreviewDialog } from '@/components/sites'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/card'
import { confirm } from '@/components/ui/dialog'
import { Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from '@/components/ui/dropdown'
import { cn, errorMessage, puckId, slugify, timeAgo } from '@/lib/utils'
import { publishWebsite } from '@/services/publishing'
import { createPage, getPage, listVersions, savePageContent, saveVersion, sortPages, subscribeFrozen, subscribePages, subscribeWebsite, updateWebsite } from '@/services/websites'
import { saveReusable, subscribeAssets, subscribeReusables } from '@/services/workspace'
import { createConfig } from '@/shared/blocks'
import { cloneWithNewIds, makeLinkResolver, parseContent, renderItemNode, slotNames, type PuckItem } from '@/shared/render'
import { fontLabel, fontsUsedIn } from '@/shared/fonts'
import { SITE_CSS } from '@/shared/site-css'
import { globalStylesCss, VIEWPORT_WIDTHS } from '@/shared/style'
import type { Asset, BlockContext, Page, PageVersion, ReusableComponent, Website } from '@/shared/types'
import { EditorEnvContext, useEditorEnv } from './context'
import { fieldRenderers } from './fields'
import { assetToValue, AssetThumb, FileDropZone, UploadButton } from './fields/AssetPicker'
import { FontList, FontSelect, loadFont, siteFontChoices } from './fonts'
import { LayersPanel } from './Layers'
import { AiPanel } from './AiPanel'
import { DrawPanel } from './DrawPanel'
import { ElementsPanel } from './ElementsPanel'
import { FrozenBox, FrozenContext, FrozenList, useFrozen, useFrozenActions, useFrozenSync } from './frozen'
import { armInsert, handleArmedInsert } from './inserts'
import { groupItems, patchItem, ungroup } from './tree'
import { withFrozen, type FrozenItem } from '@/shared/frozen'
import { clearBackup, readBackup, useAutosave, type SaveStatus } from './useAutosave'

const usePuck = createUsePuck()
const config = createConfig(fieldRenderers)

const VIEWPORTS = [
  { width: VIEWPORT_WIDTHS.desktop, label: 'Desktop', icon: 'Monitor' as const },
  { width: VIEWPORT_WIDTHS.tablet, label: 'Tablet', icon: 'Tablet' as const },
  { width: VIEWPORT_WIDTHS.mobile, label: 'Mobile', icon: 'Smartphone' as const },
]
const IFRAME = { enabled: true, waitForStyles: false, syncHostStyles: false }
const READ_ONLY_PERMISSIONS = { drag: false, duplicate: false, delete: false, edit: false, insert: false }
const interactive = (el: HTMLElement | null) => (el ? registerOverlayPortal(el) : undefined)

/** Site CSS for the canvas. Passed by context so the iframe override below stays one stable component. */
const CanvasCssContext = createContext('')
// Defined once at module level: a new override component on every render would remount the whole canvas
// (that is what used to drop focus after the first typed letter).
const OVERRIDES: Partial<Overrides> = { iframe: ({ children, document }) => <IframeStyles document={document}>{children}</IframeStyles> }

type ActionHandler = (action: PuckAction) => void

type Mode = { kind: 'page'; site: Website; page: Page; pages: Page[] } | { kind: 'component'; component: ReusableComponent }

export default function EditorPage() {
  const { websiteId, pageId, componentId } = useParams()
  const { workspaceId } = useAuth()
  const [site, setSite] = useState<Website | null | undefined>(undefined)
  const [pages, setPages] = useState<Page[] | null>(null)
  const [page, setPage] = useState<Page | null | undefined>(undefined)
  const [reusables, setReusables] = useState<ReusableComponent[] | null>(null)
  const [frozen, setFrozen] = useState<FrozenItem[] | null>(null)

  useEffect(() => (websiteId ? subscribeWebsite(websiteId, setSite) : undefined), [websiteId])
  useEffect(() => (websiteId && workspaceId ? subscribeFrozen(workspaceId, websiteId, setFrozen) : undefined), [websiteId, workspaceId])
  useEffect(() => (websiteId && workspaceId ? subscribePages(workspaceId, websiteId, setPages) : undefined), [websiteId, workspaceId])
  useEffect(() => (workspaceId ? subscribeReusables(workspaceId, setReusables) : undefined), [workspaceId])
  // Load the page document once per page; the editor owns its content after that.
  useEffect(() => {
    if (!pageId) return
    setPage(undefined)
    getPage(pageId).then(setPage).catch(() => setPage(null))
  }, [pageId])

  if (componentId) {
    if (!reusables) return <Center><Spinner /></Center>
    const component = reusables.find((r) => r.id === componentId)
    if (!component) return <Center>Reusable component not found. <Link to="/templates" className="text-primary">Back</Link></Center>
    return <EditorShell key={component.id} mode={{ kind: 'component', component }} reusables={reusables} frozen={[]} />
  }
  if (site === undefined || page === undefined || !pages || !reusables || !frozen) return <Center><Spinner /></Center>
  if (!site || !page || page.websiteId !== site.id || site.workspaceId !== workspaceId) return <Center>Page not found. <Link to="/websites" className="text-primary">Back to websites</Link></Center>
  return <EditorShell key={page.id} mode={{ kind: 'page', site, page, pages: sortPages(pages, site.pageOrder) }} reusables={reusables} frozen={frozen} />
}

function Center({ children }: { children: ReactNode }) {
  return <div className="flex h-full items-center justify-center gap-2 text-sm text-muted">{children}</div>
}

function EditorShell({ mode, reusables, frozen }: { mode: Mode; reusables: ReusableComponent[]; frozen: FrozenItem[] }) {
  const { user, can } = useAuth()
  const readOnly = !can('editor')
  const pageId = mode.kind === 'page' ? mode.page.id : ''
  const initial = useMemo<Data>(() => {
    if (mode.kind === 'page') {
      const backup = readBackup(mode.page.id)
      if (backup && backup.baseRevision === mode.page.revision && backup.json !== mode.page.contentJson) {
        setTimeout(() => toast.message('Recovered unsaved changes from this browser', { description: 'They will be saved automatically.' }), 300)
        return withFrozen(parseContent(backup.json), frozen, mode.page.id)
      }
      if (backup) clearBackup(mode.page.id)
      return withFrozen(parseContent(mode.page.contentJson), frozen, mode.page.id)
    }
    const item = JSON.parse(mode.component.contentJson)
    return { root: { props: {} }, content: [item], zones: {} }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const initialJson = mode.kind === 'page' ? mode.page.contentJson : JSON.stringify({ root: { props: {} }, content: [JSON.parse(mode.component.contentJson)], zones: {} })

  const save = useCallback(
    async (json: string, base: number) => {
      if (mode.kind === 'page') return savePageContent(mode.page.id, json, base, user!.uid)
      const d = JSON.parse(json)
      if (!d.content?.length) throw new Error('A reusable component needs exactly one top-level element.')
      if (d.content.length > 1) throw new Error('Reusable components hold one top-level element — wrap them in a Section or Container.')
      await saveReusable(mode.component.workspaceId, mode.component.name, d.content[0], mode.component.id)
      return base + 1
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  const autosave = useAutosave({ key: mode.kind === 'page' ? mode.page.id : `rc-${mode.component.id}`, initialJson, initialRevision: mode.kind === 'page' ? mode.page.revision : 0, save, enabled: !readOnly })
  const frozenSync = useFrozenSync({ site: mode.kind === 'page' ? mode.site : null, pageId, uid: user?.uid || '', list: frozen, readOnly, onPage: autosave.onChangeData as (d: Data) => void })
  // Flush recovered content right away (the page's own content, without frozen items).
  useEffect(() => {
    const j = JSON.stringify(mode.kind === 'page' ? { ...initial, content: (initial.content as PuckItem[]).filter((c) => !c.props?._frozen) } : initial)
    if (j !== initialJson) autosave.onChange(j)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Keep these stable while typing: page/site snapshots re-arrive after every save.
  const pagesSig = mode.kind === 'page' ? JSON.stringify(mode.pages.map((p) => [p.id, p.slug, p.name, p.isHomepage])) : ''
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const pages = useMemo(() => (mode.kind === 'page' ? mode.pages : []), [pagesSig])
  const site = mode.kind === 'page' ? mode.site : null

  const collapseKey = `lps-collapsed:${mode.kind === 'page' ? mode.page.id : mode.component.id}`
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(collapseKey) || '[]'))
    } catch {
      return new Set()
    }
  })
  const toggleCollapsed = useCallback(
    (id: string, force?: boolean) =>
      setCollapsed((prev) => {
        const next = new Set(prev)
        if (force ?? !next.has(id)) next.add(id)
        else next.delete(id)
        try {
          localStorage.setItem(collapseKey, JSON.stringify([...next]))
        } catch {
          /* storage unavailable */
        }
        return next
      }),
    [collapseKey],
  )
  const actionHandler = useRef<ActionHandler | null>(null)
  const puckApi = useRef<(() => any) | null>(null)
  const [drawTool, setDrawTool] = useState<BlockContext['drawTool']>(null)

  const metadata = useMemo(() => {
    const ctx: BlockContext = {
      mode: 'edit',
      websiteId: site?.id || '',
      resolveLink: makeLinkResolver(pages, '/', 'edit'),
      reusables: Object.fromEntries(reusables.filter((r) => mode.kind !== 'component' || r.id !== mode.component.id).map((r) => [r.id, { name: r.name, item: JSON.parse(r.contentJson) }])),
      formAction: () => '#',
      isCollapsed: (id) => collapsed.has(id),
      toggleCollapsed,
      interactive,
      drawTool,
      updateProps: (id, patch) => {
        const puck = puckApi.current?.()
        if (!puck) return
        const next = patchItem(config, puck.appState.data, id, patch)
        if (next) puck.dispatch({ type: 'setData', data: next })
      },
    }
    ctx.renderItem = (item: any) => renderItemNode(config, item, ctx)
    return { ctx }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reusables, pages, site?.id, collapsed, toggleCollapsed, drawTool])

  const siteCss = globalStylesCss(site?.globalStyles) + SITE_CSS
  const globalStyles = site?.globalStyles
  const env = useMemo(() => ({ websiteId: site?.id || null, pages, reusables, readOnly, globalStyles, collapsed, toggleCollapsed, drawTool, setDrawTool }), [site?.id, pages, reusables, readOnly, globalStyles, collapsed, toggleCollapsed, drawTool])
  const frozenEnv = useMemo(
    () => ({ site, pageId, pages, uid: user?.uid || '', list: frozen, readOnly, synced: frozenSync.synced, quiet: frozenSync.quiet }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [site?.id, pageId, pages, user?.uid, frozen, readOnly],
  )

  return (
    <EditorEnvContext.Provider value={env}>
      <FrozenContext.Provider value={frozenEnv}>
      <CanvasCssContext.Provider value={siteCss}>
        <div className="lps-editor">
          <Puck
            config={config}
            data={initial}
            metadata={metadata}
            onChange={frozenSync.onData}
            onAction={(action, state, prev) => (frozenSync.onAction(action, state, prev), actionHandler.current?.(action))}
            iframe={IFRAME}
            viewports={VIEWPORTS}
            permissions={readOnly ? READ_ONLY_PERMISSIONS : undefined}
            overrides={OVERRIDES}
          >
            <EditorLayout mode={mode} autosave={autosave} actionHandler={actionHandler} puckApi={puckApi} />
          </Puck>
        </div>
      </CanvasCssContext.Provider>
      </FrozenContext.Provider>
    </EditorEnvContext.Provider>
  )
}

function IframeStyles({ document: doc, children }: { document?: Document; children: ReactNode }) {
  const css = useContext(CanvasCssContext)
  const data = usePuck((s) => s.appState.data)
  useEffect(() => {
    if (!doc) return
    let el = doc.getElementById('lps-site-css') as HTMLStyleElement | null
    if (!el) {
      el = doc.createElement('style')
      el.id = 'lps-site-css'
      doc.head.appendChild(el)
    }
    el.textContent = css
  }, [doc, css])
  // Load every Google font the page uses (theme fonts, style panel fonts, fonts inside rich text).
  useEffect(() => {
    if (!doc) return
    const t = setTimeout(() => fontsUsedIn(css, JSON.stringify(data)).forEach((f) => loadFont(doc, f)), 150)
    return () => clearTimeout(t)
  }, [doc, css, data])
  return <>{children}</>
}

type Panel = 'add' | 'elements' | 'ai' | 'draw' | 'layers' | 'pages' | 'fonts' | 'reusable' | 'assets' | 'history'

function EditorLayout({ mode, autosave, actionHandler, puckApi }: { mode: Mode; autosave: ReturnType<typeof useAutosave>; actionHandler: React.MutableRefObject<ActionHandler | null>; puckApi: React.MutableRefObject<(() => any) | null> }) {
  const nav = useNavigate()
  const { can } = useAuth()
  const [panel, setPanel] = useState<Panel>('add')
  const [device, setDevice] = useState<keyof typeof VIEWPORT_WIDTHS>('desktop')
  const [previewing, setPreviewing] = useState(false)
  const [publishing, setPublishing] = useState(false)
  const dispatch = usePuck((s) => s.dispatch)
  const history = usePuck((s) => s.history)
  const selected = usePuck((s) => s.selectedItem) as PuckItem | null
  const getPuck = useGetPuck()
  // Canvas → editor bridge (drawings) and drag-from-panel inserts.
  useEffect(() => {
    puckApi.current = getPuck as any
    actionHandler.current = (action) => handleArmedInsert(action, getPuck as any)
    return () => {
      puckApi.current = null
      actionHandler.current = null
    }
  }, [getPuck, puckApi, actionHandler])

  useEffect(() => {
    dispatch({ type: 'setUi', ui: (prev) => ({ viewports: { ...prev.viewports, current: { width: VIEWPORT_WIDTHS[device], height: 'auto' } } }) })
  }, [device, dispatch])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        autosave.flush().then((ok) => ok && toast.success('Saved'))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [autosave])

  const back = mode.kind === 'page' ? `/websites/${mode.site.id}` : '/templates?tab=components'

  const publish = async () => {
    if (mode.kind !== 'page') return
    setPublishing(true)
    try {
      const ok = await autosave.flush()
      if (!ok) throw new Error('Your latest changes are not saved yet. Resolve the save issue first.')
      const res = await publishWebsite(mode.site.id)
      toast.success('Website published', { description: res.url, action: { label: 'Open', onClick: () => window.open(res.url, '_blank', 'noopener') } })
    } catch (e) {
      toast.error(`Publish failed: ${errorMessage(e)}`, { duration: 12000 })
    } finally {
      setPublishing(false)
    }
  }

  const PANELS: [Panel, typeof Blocks, string][] = [
    ['add', Blocks, 'Add'],
    ['elements', Shapes, 'Elements'],
    ...(mode.kind === 'page' ? ([['ai', Sparkles, 'AI']] as [Panel, typeof Blocks, string][]) : []),
    ['draw', PenTool, 'Draw'],
    ['layers', Layers, 'Layers'],
    ...(mode.kind === 'page' ? ([['pages', FileText, 'Pages']] as [Panel, typeof Blocks, string][]) : []),
    ['fonts', Type, 'Fonts'],
    ['reusable', Package, 'Reusable'],
    ['assets', ImageIcon, 'Assets'],
    ...(mode.kind === 'page' ? ([['history', History, 'History']] as [Panel, typeof Blocks, string][]) : []),
  ]

  return (
    <div className="flex h-screen flex-col bg-background">
      {/* Top toolbar */}
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-panel px-2">
        <Button variant="ghost" size="icon-sm" aria-label="Back" onClick={async () => (await autosave.flush(), nav(back))}>
          <ArrowLeft />
        </Button>
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[13px] font-semibold">{mode.kind === 'page' ? mode.site.name : `Component · ${mode.component.name}`}</span>
          {mode.kind === 'page' && <PageSwitcher mode={mode} flush={autosave.flush} />}
        </div>
        <div className="ml-2 flex items-center gap-0.5">
          <Button variant="ghost" size="icon-sm" aria-label="Undo" title="Undo (⌘Z)" disabled={!history.hasPast} onClick={history.back}>
            <Undo2 />
          </Button>
          <Button variant="ghost" size="icon-sm" aria-label="Redo" title="Redo (⇧⌘Z)" disabled={!history.hasFuture} onClick={history.forward}>
            <Redo2 />
          </Button>
        </div>
        <div className="mx-auto">
          <DeviceToggle value={device} onChange={setDevice} />
        </div>
        <SaveIndicator status={autosave.status} error={autosave.error} lastSavedAt={autosave.lastSavedAt} />
        {autosave.status !== 'saved' && autosave.status !== 'conflict' && (
          <Button variant="ghost" size="sm" onClick={() => autosave.flush()} title="Save now (⌘S)">
            <Save /> Save
          </Button>
        )}
        {mode.kind === 'page' && (
          <>
            <Button variant="outline" size="sm" onClick={async () => (await autosave.flush(), setPreviewing(true))}>
              <Eye /> Preview
            </Button>
            <Button size="sm" loading={publishing} disabled={!can('admin')} onClick={publish} title={can('admin') ? undefined : 'Only admins and owners can publish'}>
              <Rocket /> Publish
            </Button>
          </>
        )}
      </header>
      {autosave.status === 'conflict' && <ConflictBanner mode={mode} autosave={autosave} />}
      <div className="flex min-h-0 flex-1">
        {/* Left rail + panel */}
        <nav className="flex w-14 shrink-0 flex-col items-center gap-1 border-r border-border bg-panel py-2" aria-label="Editor panels">
          {PANELS.map(([k, Icon, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setPanel(k)}
              aria-pressed={panel === k}
              className={cn('flex w-12 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[10px] transition-colors cursor-pointer', panel === k ? 'bg-elevated text-foreground' : 'text-muted hover:bg-panel-2 hover:text-foreground')}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </nav>
        <aside className="w-64 shrink-0 overflow-y-auto border-r border-border bg-panel">
          <div className="sticky top-0 z-10 border-b border-border bg-panel px-3 py-2.5 text-[12px] font-semibold">{PANELS.find((p) => p[0] === panel)?.[2]}</div>
          {panel === 'add' && (
            <div className="lps-components p-2">
              <Puck.Components />
            </div>
          )}
          {panel === 'elements' && <ElementsPanel />}
          {panel === 'ai' && mode.kind === 'page' && <AiPanel site={mode.site} pageId={mode.page.id} pageName={mode.page.name} />}
          {panel === 'draw' && <DrawPanel />}
          {panel === 'layers' && <LayersPanel />}
          {panel === 'pages' && mode.kind === 'page' && <PagesPanel mode={mode} flush={autosave.flush} />}
          {panel === 'reusable' && <ReusablePanel mode={mode} />}
          {panel === 'fonts' && <FontsPanel mode={mode} />}
          {panel === 'assets' && <AssetsPanel />}
          {panel === 'history' && mode.kind === 'page' && <HistoryPanel page={mode.page} flush={autosave.flush} />}
        </aside>
        {/* Canvas */}
        <main className="relative min-w-0 flex-1 overflow-auto bg-[#0c0c0e]">
          <div className="mx-auto h-full py-4 transition-[width] duration-300" style={{ width: device === 'desktop' ? 'calc(100% - 32px)' : VIEWPORT_WIDTHS[device], maxWidth: '100%' }}>
            <div className="h-full overflow-hidden rounded-lg border border-border bg-white shadow-2xl">
              <Puck.Preview />
            </div>
          </div>
        </main>
        {/* Properties */}
        <aside className="w-80 shrink-0 overflow-y-auto border-l border-border bg-panel">
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-panel px-3 py-2.5">
            <span className="text-[12px] font-semibold">{selected ? (config.components as any)[selected.type]?.label || selected.type : mode.kind === 'page' ? 'Page' : 'Component'}</span>
            {selected && <SelectedActions item={selected} />}
          </div>
          {selected ? (
            <div className="lps-fields">
              {selected.props?._frozen && <FrozenBox fid={selected.props._frozen} />}
              <Puck.Fields />
            </div>
          ) : (
            <div className="p-4 text-[12px] leading-relaxed text-muted">
              Select a component on the canvas or in Layers to edit its content and style. Double-click text on the canvas to edit it in place.
              {mode.kind === 'page' && (
                <div className="mt-4 rounded-lg border border-border p-3">
                  <div className="mb-1 font-medium text-foreground">{mode.page.name}</div>
                  <div className="font-mono text-[11px]">/{mode.page.isHomepage ? '' : `${mode.page.slug}/`}</div>
                  <Link to={`/websites/${mode.site.id}/pages`} className="mt-2 inline-block text-primary hover:underline">
                    Page settings & SEO →
                  </Link>
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
      {previewing && mode.kind === 'page' && <SitePreviewDialog site={mode.site} initialPageId={mode.page.id} onClose={() => setPreviewing(false)} />}
    </div>
  )
}

function SaveIndicator({ status, error, lastSavedAt }: { status: SaveStatus; error: string | null; lastSavedAt: Date | null }) {
  const map: Record<SaveStatus, [ReactNode, string, string]> = {
    saved: [<Check key="i" className="h-3.5 w-3.5" />, 'Saved', 'text-muted'],
    dirty: [<Cloud key="i" className="h-3.5 w-3.5" />, 'Unsaved changes', 'text-muted'],
    saving: [<Loader2 key="i" className="h-3.5 w-3.5 animate-spin" />, 'Saving…', 'text-muted'],
    error: [<CloudOff key="i" className="h-3.5 w-3.5" />, 'Save failed — retrying', 'text-danger'],
    offline: [<CloudOff key="i" className="h-3.5 w-3.5" />, 'Offline — will retry', 'text-warning'],
    conflict: [<X key="i" className="h-3.5 w-3.5" />, 'Conflict', 'text-danger'],
  }
  const [icon, label, cls] = map[status]
  return (
    <span className={cn('flex items-center gap-1.5 px-1 text-[12px]', cls)} title={error || (lastSavedAt ? `Last saved ${lastSavedAt.toLocaleTimeString()}` : undefined)} role="status" aria-live="polite">
      {icon}
      {label}
    </span>
  )
}

function ConflictBanner({ mode, autosave }: { mode: Mode; autosave: ReturnType<typeof useAutosave> }) {
  if (mode.kind !== 'page') return null
  return (
    <div className="flex items-center gap-3 border-b border-danger/30 bg-danger/10 px-4 py-2 text-[13px]">
      <span className="flex-1 text-danger">This page was saved from another tab or by a collaborator. Your recent edits are kept in this browser and have not been saved.</span>
      <Button size="sm" variant="outline" onClick={() => (clearBackup(mode.page.id), window.location.reload())}>
        Load their version
      </Button>
      <Button
        size="sm"
        variant="danger"
        onClick={async () => {
          const remote = await getPage(mode.page.id)
          if (remote && (await confirm({ title: 'Overwrite with your version?', description: 'The other changes will be replaced by what you see now. You can still restore earlier versions from History.', danger: true, confirmLabel: 'Overwrite' })))
            autosave.forceOverwrite(remote.revision)
        }}
      >
        Keep mine
      </Button>
    </div>
  )
}

function PageSwitcher({ mode, flush }: { mode: Extract<Mode, { kind: 'page' }>; flush: () => Promise<boolean> }) {
  const nav = useNavigate()
  return (
    <Dropdown>
      <DropdownTrigger asChild>
        <button className="flex items-center gap-1 rounded-md border border-border px-2 py-1 text-[12px] text-muted hover:text-foreground cursor-pointer">
          {mode.page.isHomepage && <Home className="h-3 w-3" />}
          {mode.page.name}
          <ChevronDown className="h-3 w-3" />
        </button>
      </DropdownTrigger>
      <DropdownContent align="start">
        {mode.pages.map((p) => (
          <DropdownItem key={p.id} icon={p.isHomepage ? <Home /> : <FileText />} onSelect={async () => (await flush(), nav(`/editor/${mode.site.id}/${p.id}`))}>
            <span className="flex-1">{p.name}</span>
            {p.id === mode.page.id && <Check className="h-3.5 w-3.5" />}
          </DropdownItem>
        ))}
        <DropdownSeparator />
        <DropdownItem icon={<FileText />} onSelect={() => nav(`/websites/${mode.site.id}/pages`)}>
          Manage pages…
        </DropdownItem>
      </DropdownContent>
    </Dropdown>
  )
}

function PagesPanel({ mode, flush }: { mode: Extract<Mode, { kind: 'page' }>; flush: () => Promise<boolean> }) {
  const nav = useNavigate()
  const { user, can } = useAuth()
  const [name, setName] = useState('')
  return (
    <div className="flex flex-col gap-1 p-2">
      {mode.pages.map((p) => (
        <button
          key={p.id}
          type="button"
          onClick={async () => (await flush(), nav(`/editor/${mode.site.id}/${p.id}`))}
          className={cn('flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-[12px] cursor-pointer', p.id === mode.page.id ? 'bg-elevated text-foreground' : 'text-muted hover:bg-panel-2')}
        >
          {p.isHomepage ? <Home className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
          <span className="flex-1 truncate">{p.name}</span>
          <span className="font-mono text-[10px] text-subtle">/{p.isHomepage ? '' : p.slug}</span>
        </button>
      ))}
      {can('admin') && (
        <form
          className="mt-2 flex gap-1.5"
          onSubmit={async (e) => {
            e.preventDefault()
            const slug = slugify(name)
            if (!name.trim() || !slug) return
            if (mode.pages.some((p) => p.slug === slug)) return toast.error('A page with that URL already exists')
            try {
              const id = await createPage(mode.site, user!.uid, name, slug)
              setName('')
              await flush()
              nav(`/editor/${mode.site.id}/${id}`)
            } catch (er) {
              toast.error(errorMessage(er))
            }
          }}
        >
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New page name" className="h-7 flex-1 rounded-md border border-border bg-panel-2 px-2 text-[12px]" />
          <Button size="xs" type="submit" aria-label="Add page">
            <Plus />
          </Button>
        </form>
      )}
      <FrozenList />
    </div>
  )
}

function insertAtEnd(dispatch: any, item: PuckItem) {
  dispatch({ type: 'setData', data: (prev: Data) => ({ ...prev, content: [...prev.content, item as any] }) })
}

function SelectedActions({ item }: { item: PuckItem }) {
  const { workspaceId } = useAuth()
  const { readOnly } = useEditorEnv()
  const { collapsed, toggleCollapsed } = useEditorEnv()
  const frozenEnv = useFrozen()
  const frozenActions = useFrozenActions()
  const getPuck = useGetPuck()
  const collapsible = slotNames(config, item.type).length > 0
  if (readOnly || item.type === 'ReusableRef')
    return collapsible ? <CollapseButton id={item.props.id} collapsed={collapsed.has(item.props.id)} onToggle={toggleCollapsed} /> : null
  const label = item.props._label || (config.components as any)[item.type]?.label || item.type
  const group = () => {
    const puck = getPuck()
    const out = groupItems(config, puck.appState.data, [item.props.id])
    if ('error' in out) return toast.message(out.error)
    puck.dispatch({ type: 'setData', data: out.data })
    toast.success('Grouped', { description: 'Drag more items into the group, or Shift-click items in Layers to group several at once.' })
  }
  const unGroup = () => {
    const puck = getPuck()
    const next = ungroup(config, puck.appState.data, item.props.id)
    if (next) puck.dispatch({ type: 'setData', data: next })
  }
  return (
    <span className="flex items-center gap-0.5">
    {collapsible && <CollapseButton id={item.props.id} collapsed={collapsed.has(item.props.id)} onToggle={toggleCollapsed} />}
    {item.type === 'Group' ? (
      <Button size="icon-sm" variant="ghost" title="Ungroup" aria-label="Ungroup" onClick={unGroup}>
        <Ungroup />
      </Button>
    ) : (
      !item.props._frozen && (
        <Button size="icon-sm" variant="ghost" title="Group (wrap in a Group)" aria-label="Group" onClick={group}>
          <Group />
        </Button>
      )
    )}
    {frozenEnv?.site && !item.props._frozen && (
      <Button size="icon-sm" variant="ghost" title="Freeze across all pages" aria-label="Freeze across all pages" onClick={() => frozenActions.freeze(item, label)}>
        <Snowflake />
      </Button>
    )}
    <Button
      size="icon-sm"
      variant="ghost"
      title="Save as reusable component"
      onClick={async () => {
        const name = window.prompt('Name this reusable component', (config.components as any)[item.type]?.label || item.type)
        if (!name) return
        try {
          await saveReusable(workspaceId!, name, cloneWithNewIds(config, item, puckId))
          toast.success(`Saved “${name}” — find it in the Reusable panel`)
        } catch (e) {
          toast.error(errorMessage(e))
        }
      }}
    >
      <Package />
    </Button>
    </span>
  )
}

function CollapseButton({ id, collapsed, onToggle }: { id: string; collapsed: boolean; onToggle: (id: string) => void }) {
  return (
    <Button size="icon-sm" variant="ghost" title={collapsed ? 'Expand on canvas' : 'Collapse on canvas (editor only)'} aria-label={collapsed ? 'Expand on canvas' : 'Collapse on canvas'} onClick={() => onToggle(id)}>
      {collapsed ? <ChevronsUpDown /> : <ChevronsDownUp />}
    </Button>
  )
}

function ReusablePanel({ mode }: { mode: Mode }) {
  const { reusables, readOnly } = useEditorEnv()
  const dispatch = usePuck((s) => s.dispatch)
  const list = reusables.filter((r) => mode.kind !== 'component' || r.id !== mode.component.id)
  if (!list.length) return <p className="p-4 text-[12px] text-muted">No reusable components yet. Select any component and click “Save reusable” in the properties panel.</p>
  return (
    <div className="flex flex-col gap-2 p-2">
      {list.map((r) => (
        <div key={r.id} className="rounded-lg border border-border p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[12px] font-medium">{r.name}</span>
            <Link to={`/component/${r.id}`} className="text-[11px] text-primary hover:underline">
              Edit
            </Link>
          </div>
          <div className="mt-0.5 text-[11px] text-subtle">Updated {timeAgo(r.updatedAt)}</div>
          {!readOnly && (
            <div className="mt-2 flex gap-1.5">
              <Button size="xs" variant="secondary" title="Stays in sync with the original" onClick={() => insertAtEnd(dispatch, { type: 'ReusableRef', props: { id: puckId('ReusableRef'), componentId: r.id } })}>
                Insert linked
              </Button>
              <Button size="xs" variant="outline" title="An independent copy you can customize" onClick={() => insertAtEnd(dispatch, cloneWithNewIds(config, JSON.parse(r.contentJson), puckId))}>
                Insert copy
              </Button>
            </div>
          )}
        </div>
      ))}
      <p className="px-1 text-[11px] text-subtle">Inserted at the end of the page — drag to reposition.</p>
    </div>
  )
}

function AssetsPanel() {
  const { workspaceId } = useAuth()
  const { websiteId, readOnly } = useEditorEnv()
  const [assets, setAssets] = useState<Asset[]>([])
  const dispatch = usePuck((s) => s.dispatch)
  const selected = usePuck((s) => s.selectedItem) as PuckItem | null
  const getSelectorForId = usePuck((s) => s.getSelectorForId)
  useEffect(() => (workspaceId ? subscribeAssets(workspaceId, setAssets) : undefined), [workspaceId])

  const images = assets.filter((a) => a.category === 'image' && (a.websiteId === websiteId || a.websiteId === null))
  const use = (a: Asset) => {
    if (selected?.type === 'Image') {
      const sel = getSelectorForId(selected.props.id)
      if (sel) return dispatch({ type: 'replace', destinationIndex: sel.index, destinationZone: sel.zone, data: { ...selected, props: { ...selected.props, src: assetToValue(a, selected.props.src?.alt) } } as any })
    }
    insertAtEnd(dispatch, { type: 'Image', props: { id: puckId('Image'), src: assetToValue(a), alt: '', caption: '', aspect: 'auto', fit: 'cover', position: 'center', style: {} } })
  }
  // Dragging an asset onto the canvas inserts an Image; the armed props fill it in.
  const arm = (a: Asset) => armInsert('Image', { src: assetToValue(a), alt: '' })
  return (
    <FileDropZone websiteId={websiteId} className="min-h-full p-2">
      {!readOnly && (
        <div className="mb-2">
          <UploadButton websiteId={websiteId} />
        </div>
      )}
      <p className="mb-2 text-[11px] leading-relaxed text-subtle">
        {readOnly ? 'Images available to this website.' : selected?.type === 'Image' ? 'Click an image to replace the selected image, or drag it onto the page.' : 'Drag an image onto the page, or click to add it at the end. Drop files from your computer here to upload.'}
      </p>
      {images.length === 0 && <p className="rounded-lg border border-dashed border-border p-4 text-center text-[12px] text-muted">No images yet. Drop files here or click Upload.</p>}
      <Drawer direction="horizontal">
        <div className="grid grid-cols-2 gap-1.5">
          {images.map((a) => (
            <div key={a.id} onPointerDownCapture={() => !readOnly && arm(a)}>
              <Drawer.Item name="Image" id={`asset-${a.id}`} isDragDisabled={readOnly}>
                {() => (
                  <button type="button" disabled={readOnly} onClick={() => use(a)} title={`${a.name} — drag onto the page or click to add`} className="block aspect-square w-full overflow-hidden rounded-md border border-border hover:border-primary cursor-grab active:cursor-grabbing">
                    <AssetThumb asset={a} />
                  </button>
                )}
              </Drawer.Item>
            </div>
          ))}
        </div>
      </Drawer>
    </FileDropZone>
  )
}

function FontsPanel({ mode }: { mode: Mode }) {
  const { can } = useAuth()
  const { readOnly, globalStyles } = useEditorEnv()
  const data = usePuck((s) => s.appState.data)
  const selected = usePuck((s) => s.selectedItem) as PuckItem | null
  const dispatch = usePuck((s) => s.dispatch)
  const getSelectorForId = usePuck((s) => s.getSelectorForId)
  const site = mode.kind === 'page' ? mode.site : null
  const canTheme = !!site && can('admin')
  const hasStyle = !!selected && (config.components as any)[selected.type]?.fields?.style
  const [target, setTarget] = useState<'selected' | 'heading' | 'body'>(hasStyle ? 'selected' : 'heading')
  useEffect(() => {
    if (hasStyle) setTarget('selected')
  }, [hasStyle, selected?.props.id])
  const used = useMemo(() => fontsUsedIn(JSON.stringify(data)), [data])

  const setTheme = async (key: 'headingFont' | 'bodyFont', stack: string) => {
    if (!site) return
    try {
      await updateWebsite(site.id, { globalStyles: { ...site.globalStyles, [key]: stack } as any })
      toast.success(`${key === 'headingFont' ? 'Heading' : 'Body'} font set to ${fontLabel(stack)}`, { description: 'Publish to update the live site.' })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  const applyToSelected = (stack: string) => {
    if (!selected || !hasStyle) return toast.message('Select a component on the canvas first')
    const sel = getSelectorForId(selected.props.id)
    if (!sel) return
    const style = selected.props.style || {}
    dispatch({ type: 'replace', destinationIndex: sel.index, destinationZone: sel.zone, data: { ...selected, props: { ...selected.props, style: { ...style, base: { ...style.base, fontFamily: stack } } } } as any })
    toast.success(`Font set to ${fontLabel(stack)}`)
  }
  const pick = (stack: string) => (target === 'selected' ? applyToSelected(stack) : setTheme(target === 'heading' ? 'headingFont' : 'bodyFont', stack))

  return (
    <div className="flex h-[calc(100%-41px)] flex-col gap-3 p-3">
      {site && (
        <div className="flex flex-col gap-2 rounded-lg border border-border p-2.5">
          <div className="text-[11px] font-medium uppercase tracking-wide text-subtle">Website fonts</div>
          <label className="text-[11px] text-muted">
            Headings
            <FontSelect disabled={!canTheme} allowDefault={false} value={globalStyles?.headingFont} extra={siteFontChoices(globalStyles, false)} onChange={(v) => setTheme('headingFont', v)} />
          </label>
          <label className="text-[11px] text-muted">
            Body text
            <FontSelect disabled={!canTheme} allowDefault={false} value={globalStyles?.bodyFont} extra={siteFontChoices(globalStyles, false)} onChange={(v) => setTheme('bodyFont', v)} />
          </label>
          {!canTheme && <p className="text-[11px] text-subtle">Only admins can change website fonts.</p>}
        </div>
      )}
      {used.length > 0 && (
        <div>
          <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-subtle">Used on this page</div>
          <div className="flex flex-wrap gap-1">
            {used.map((f) => (
              <span key={f} className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted" style={{ fontFamily: `'${f}'` }}>
                {f}
              </span>
            ))}
          </div>
        </div>
      )}
      {!readOnly && (
        <div>
          <div className="mb-1 text-[11px] font-medium uppercase tracking-wide text-subtle">Click a font to apply it to</div>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-panel-2 p-0.5 text-[11px]">
            {(
              [
                ['selected', 'Selection', !hasStyle],
                ['heading', 'Headings', !canTheme],
                ['body', 'Body', !canTheme],
              ] as const
            ).map(([k, label, disabled]) => (
              <button key={k} type="button" disabled={disabled} onClick={() => setTarget(k)} className={cn('rounded-md py-1 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40', target === k ? 'bg-elevated text-foreground shadow' : 'text-muted hover:text-foreground')}>
                {label}
              </button>
            ))}
          </div>
          {target === 'selected' && selected && <p className="mt-1 truncate text-[11px] text-subtle">Applies to the selected {(config.components as any)[selected.type]?.label || selected.type}. To style part of a text, select the words on the canvas and use the toolbar.</p>}
        </div>
      )}
      <FontList value={target === 'heading' ? globalStyles?.headingFont : target === 'body' ? globalStyles?.bodyFont : selected?.props.style?.base?.fontFamily} extra={target === 'selected' ? siteFontChoices(globalStyles) : siteFontChoices(globalStyles, false)} onPick={(stack) => !readOnly && pick(stack)} style={{ flex: 1, minHeight: 280 }} />
    </div>
  )
}

function HistoryPanel({ page, flush }: { page: Page; flush: () => Promise<boolean> }) {
  const { user } = useAuth()
  const { readOnly } = useEditorEnv()
  const dispatch = usePuck((s) => s.dispatch)
  const getData = usePuck((s) => s.appState.data)
  const history = usePuck((s) => s.history)
  const [versions, setVersions] = useState<PageVersion[] | null>(null)
  const [label, setLabel] = useState('')
  const load = useCallback(() => {
    listVersions(page).then(setVersions).catch((e) => (toast.error(errorMessage(e)), setVersions([])))
  }, [page])
  useEffect(load, [load])
  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="text-[11px] text-muted">
        Undo history: step {history.index + 1} of {history.histories.length}
      </div>
      {!readOnly && (
        <form
          className="flex gap-1.5"
          onSubmit={async (e) => {
            e.preventDefault()
            await flush()
            await saveVersion(page, JSON.stringify(getData), user!.uid, label)
            setLabel('')
            toast.success('Version saved')
            load()
          }}
        >
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Version name (optional)" className="h-7 flex-1 rounded-md border border-border bg-panel-2 px-2 text-[12px]" />
          <Button size="xs" type="submit">
            Save version
          </Button>
        </form>
      )}
      <div className="text-[11px] font-medium uppercase tracking-wide text-subtle">Saved versions</div>
      {versions === null ? (
        <Spinner />
      ) : versions.length === 0 ? (
        <p className="text-[12px] text-muted">No versions yet. A version is saved automatically each time you publish.</p>
      ) : (
        versions.map((v) => (
          <div key={v.id} className="rounded-lg border border-border p-2">
            <div className="text-[12px] font-medium">
              v{v.versionNumber} {v.label && <span className="text-muted">· {v.label}</span>}
            </div>
            <div className="text-[11px] text-subtle">{timeAgo(v.createdAt)}</div>
            {!readOnly && (
              <Button
                size="xs"
                variant="outline"
                className="mt-1.5"
                onClick={async () => {
                  if (!(await confirm({ title: `Restore version ${v.versionNumber}?`, description: 'The current content is replaced in the editor. You can undo this.', confirmLabel: 'Restore' }))) return
                  dispatch({ type: 'setData', data: withFrozenFromCanvas(getData, parseContent(v.contentJson)) })
                  toast.success(`Restored v${v.versionNumber}`)
                }}
              >
                Restore
              </Button>
            )}
          </div>
        ))
      )}
    </div>
  )
}

/** Keep the frozen items currently on the canvas when restoring a saved version. */
function withFrozenFromCanvas(current: Data, restored: Data): Data {
  const items = (current.content as PuckItem[]) || []
  const top: PuckItem[] = []
  let i = 0
  while (i < items.length && items[i].props?._frozen) top.push(items[i++])
  const bottom: PuckItem[] = []
  let j = items.length - 1
  while (j >= i && items[j].props?._frozen) bottom.unshift(items[j--])
  return { ...restored, content: [...top, ...((restored.content as PuckItem[]) || []), ...bottom] as any }
}

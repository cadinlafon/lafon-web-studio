import { Archive, ArchiveRestore, Copy, ExternalLink, Eye, Globe, Monitor, MoreHorizontal, Pencil, Settings2, Smartphone, Tablet, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '@/app/auth'
import { Badge } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { confirm, Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from '@/components/ui/dropdown'
import { Field, Input, NativeSelect, Textarea } from '@/components/ui/input'
import { api } from '@/lib/api'
import { cn, errorMessage, timeAgo } from '@/lib/utils'
import { createWebsite, deleteWebsiteData, duplicateWebsite, getPage, listFrozen, listPages, sortPages, updateWebsite } from '@/services/websites'
import { saveTemplate, subscribeReusables, subscribeTemplates, type CustomTemplate } from '@/services/workspace'
import { createConfig } from '@/shared/blocks'
import { collectReusableIds, parseContent, renderDocument } from '@/shared/render'
import { withFrozen, type FrozenItem } from '@/shared/frozen'
import { VIEWPORT_WIDTHS } from '@/shared/style'
import { TEMPLATES } from '@/shared/templates'
import type { Page, ReusableComponent, Website, WebsiteStatus } from '@/shared/types'

const headless = createConfig()

export function StatusBadge({ status }: { status: WebsiteStatus }) {
  const map: Record<WebsiteStatus, ['success' | 'warning' | 'danger' | 'default' | 'info', string]> = {
    draft: ['default', 'Draft'],
    published: ['success', 'Published'],
    publishing: ['info', 'Publishing…'],
    failed: ['danger', 'Failed'],
    archived: ['warning', 'Archived'],
  }
  const [v, l] = map[status] || map.draft
  return <Badge variant={v}>{l}</Badge>
}

export function siteUrl(site: Website): string | null {
  if (site.primaryHostname) return `https://${site.primaryHostname}/`
  return site.publishedUrl || null
}

/** Render a page to a standalone HTML string for sandboxed in-app previews. */
export function previewHtml(site: Website, page: Page, pages: Page[], reusables: ReusableComponent[] = [], frozen: FrozenItem[] = []) {
  const data = withFrozen(parseContent(page.contentJson), frozen, page.id)
  const map: Record<string, { name: string; item: unknown }> = {}
  for (const id of collectReusableIds(headless, data)) {
    const r = reusables.find((x) => x.id === id)
    if (r) map[id] = { name: r.name, item: JSON.parse(r.contentJson) }
  }
  return renderDocument({ config: headless, website: site, page, pages, data, reusables: map, mode: 'preview', anchorLinks: true })
}

function Thumb({ site }: { site: Website }) {
  const ref = useRef<HTMLDivElement>(null)
  const [html, setHtml] = useState<string | null>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), { rootMargin: '200px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  const stamp = JSON.stringify(site.updatedAt ?? '')
  useEffect(() => {
    if (!visible || !site.homePageId) return
    let cancel = false
    getPage(site.homePageId)
      .then((p) => {
        if (!cancel && p) setHtml(previewHtml(site, p, [p]))
      })
      .catch(() => {})
    return () => {
      cancel = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, site.homePageId, stamp])
  return (
    <div ref={ref} className="relative aspect-[16/10] overflow-hidden rounded-t-xl border-b border-border bg-white">
      {html ? (
        <iframe title={`${site.name} thumbnail`} sandbox="" srcDoc={html} tabIndex={-1} aria-hidden className="pointer-events-none absolute left-0 top-0 h-[400%] w-[400%] origin-top-left scale-25 border-0" loading="lazy" />
      ) : (
        <div className="flex h-full items-center justify-center bg-panel-2 text-subtle">
          <Monitor className="h-6 w-6" />
        </div>
      )}
    </div>
  )
}

export function WebsiteCard({ site, onPreview }: { site: Website; onPreview: (s: Website) => void }) {
  const { user, can } = useAuth()
  const nav = useNavigate()
  const url = siteUrl(site)
  const [busy, setBusy] = useState(false)
  const editHref = site.homePageId ? `/editor/${site.id}/${site.homePageId}` : `/websites/${site.id}`
  return (
    <div className={cn('group flex flex-col rounded-xl border border-border bg-panel transition-colors hover:border-border-strong', busy && 'opacity-60')}>
      <Link to={editHref} className="block">
        <Thumb site={site} />
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <Link to={`/websites/${site.id}`} className="block truncate text-[14px] font-semibold hover:underline">
              {site.name}
            </Link>
            {url ? (
              <a href={url} target="_blank" rel="noreferrer" className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted hover:text-foreground">
                {site.primaryHostname ? <Globe className="h-3 w-3" /> : <ExternalLink className="h-3 w-3" />}
                <span className="truncate">{url.replace(/^https?:\/\//, '')}</span>
              </a>
            ) : (
              <div className="mt-0.5 text-xs text-subtle">Not published yet</div>
            )}
          </div>
          <StatusBadge status={site.status} />
        </div>
        <div className="flex gap-4 text-[11px] text-subtle">
          <span>Edited {timeAgo(site.updatedAt)}</span>
          <span>Published {site.publishedAt ? timeAgo(site.publishedAt) : '—'}</span>
        </div>
        <div className="mt-auto flex items-center gap-1.5 pt-2">
          <Button size="sm" asChild disabled={!can('editor')}>
            <Link to={editHref}>
              <Pencil /> Edit
            </Link>
          </Button>
          <Button size="sm" variant="outline" onClick={() => onPreview(site)}>
            <Eye /> Preview
          </Button>
          <Button size="icon-sm" variant="ghost" asChild aria-label="Website settings">
            <Link to={`/websites/${site.id}/settings`}>
              <Settings2 />
            </Link>
          </Button>
          <Dropdown>
            <DropdownTrigger asChild>
              <Button size="icon-sm" variant="ghost" aria-label="More actions" className="ml-auto">
                <MoreHorizontal />
              </Button>
            </DropdownTrigger>
            <DropdownContent>
              <DropdownItem
                icon={<Copy />}
                disabled={!can('admin')}
                onSelect={async () => {
                  setBusy(true)
                  try {
                    const id = await duplicateWebsite(site, user!.uid)
                    toast.success('Website duplicated')
                    nav(`/websites/${id}`)
                  } catch (e) {
                    toast.error(errorMessage(e))
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                Duplicate
              </DropdownItem>
              {site.status === 'archived' ? (
                <DropdownItem icon={<ArchiveRestore />} disabled={!can('admin')} onSelect={() => updateWebsite(site.id, { status: site.currentDeploymentId ? 'published' : 'draft' }).catch((e) => toast.error(errorMessage(e)))}>
                  Unarchive
                </DropdownItem>
              ) : (
                <DropdownItem icon={<Archive />} disabled={!can('admin')} onSelect={() => updateWebsite(site.id, { status: 'archived' }).catch((e) => toast.error(errorMessage(e)))}>
                  Archive
                </DropdownItem>
              )}
              <DropdownSeparator />
              <DropdownItem icon={<Trash2 />} danger disabled={!can('owner')} onSelect={() => deleteWebsiteFlow(site, setBusy)}>
                Delete…
              </DropdownItem>
            </DropdownContent>
          </Dropdown>
        </div>
      </div>
    </div>
  )
}

export async function deleteWebsiteFlow(site: Website, setBusy?: (b: boolean) => void, after?: () => void) {
  const ok = await confirm({
    title: `Delete “${site.name}”?`,
    description: site.currentDeploymentId
      ? 'This takes the live website offline, disconnects its domains and permanently deletes all pages and versions. This cannot be undone.'
      : 'This permanently deletes all pages and versions. This cannot be undone.',
    confirmLabel: 'Delete website',
    danger: true,
    requireText: site.name,
  })
  if (!ok) return
  setBusy?.(true)
  try {
    if (site.currentDeploymentId || site.primaryDomainId) {
      await api(`/api/websites/${site.id}/unpublish`, { method: 'POST', body: { deleteFiles: true } })
    }
    await deleteWebsiteData(site)
    toast.success('Website deleted')
    after?.()
  } catch (e) {
    toast.error(`Couldn't delete: ${errorMessage(e)}`)
  } finally {
    setBusy?.(false)
  }
}

export function CreateWebsiteDialog({ open, onOpenChange, templateId }: { open: boolean; onOpenChange: (o: boolean) => void; templateId?: string }) {
  const { workspaceId, user } = useAuth()
  const nav = useNavigate()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [tpl, setTpl] = useState(templateId || 'blank')
  const [custom, setCustom] = useState<CustomTemplate[]>([])
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) setTpl(templateId || 'blank')
  }, [open, templateId])
  useEffect(() => (workspaceId && open ? subscribeTemplates(workspaceId, setCustom) : undefined), [workspaceId, open])
  const error = name.trim().length === 0 ? 'Give your website a name' : name.length > 80 ? 'Keep it under 80 characters' : null
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Create website" description="Start blank or from a template — everything stays editable." wide>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (error) return
            setBusy(true)
            try {
              const c = custom.find((t) => `custom:${t.id}` === tpl)
              const id = await createWebsite({
                workspaceId: workspaceId!,
                uid: user!.uid,
                name,
                description,
                templateId: c ? undefined : tpl,
                customTemplate: c ? { globalStyles: c.globalStyles, pages: JSON.parse(c.pagesJson) } : undefined,
              })
              onOpenChange(false)
              setName('')
              setDescription('')
              toast.success('Website created')
              nav(`/websites/${id}`)
            } catch (err) {
              toast.error(errorMessage(err))
            } finally {
              setBusy(false)
            }
          }}
          className="flex flex-col gap-4"
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Website name" error={name && error ? error : undefined}>
              <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. LaFarm" maxLength={80} />
            </Field>
            <Field label="Template">
              <NativeSelect value={tpl} onChange={(e) => setTpl(e.target.value)}>
                {TEMPLATES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
                {custom.length > 0 && (
                  <optgroup label="Your templates">
                    {custom.map((t) => (
                      <option key={t.id} value={`custom:${t.id}`}>
                        {t.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </NativeSelect>
            </Field>
          </div>
          <Field label="Description (optional)" hint="Used as the default SEO description.">
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={300} rows={2} />
          </Field>
          <div className="grid grid-cols-3 gap-2 max-sm:grid-cols-2">
            {TEMPLATES.map((t) => (
              <button
                type="button"
                key={t.id}
                onClick={() => setTpl(t.id)}
                className={cn('rounded-lg border p-3 text-left transition-colors cursor-pointer', tpl === t.id ? 'border-primary bg-primary/10' : 'border-border hover:border-border-strong')}
              >
                <div className="mb-2 h-1.5 w-8 rounded-full" style={{ background: t.accent }} />
                <div className="text-[13px] font-medium">{t.name}</div>
                <div className="mt-0.5 line-clamp-2 text-[11px] text-muted">{t.description}</div>
              </button>
            ))}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={!!error}>
              Create website
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

type DeviceKey = keyof typeof VIEWPORT_WIDTHS
export function DeviceToggle({ value, onChange }: { value: DeviceKey; onChange: (d: DeviceKey) => void }) {
  const items: [DeviceKey, typeof Monitor, string][] = [
    ['desktop', Monitor, 'Desktop'],
    ['tablet', Tablet, 'Tablet'],
    ['mobile', Smartphone, 'Mobile'],
  ]
  return (
    <div className="flex items-center gap-0.5 rounded-lg border border-border bg-panel-2 p-0.5">
      {items.map(([k, Icon, label]) => (
        <button
          key={k}
          type="button"
          title={label}
          aria-label={`${label} preview`}
          aria-pressed={value === k}
          onClick={() => onChange(k)}
          className={cn('flex h-7 w-8 items-center justify-center rounded-md transition-colors cursor-pointer', value === k ? 'bg-elevated text-foreground' : 'text-muted hover:text-foreground')}
        >
          <Icon className="h-4 w-4" />
        </button>
      ))}
    </div>
  )
}

/** Fullscreen sandboxed preview of the saved draft, with device sizes and a page switcher. */
export function SitePreviewDialog({ site, onClose, initialPageId }: { site: Website | null; onClose: () => void; initialPageId?: string }) {
  const { workspaceId } = useAuth()
  const [pages, setPages] = useState<Page[]>([])
  const [reusables, setReusables] = useState<ReusableComponent[]>([])
  const [frozen, setFrozen] = useState<FrozenItem[]>([])
  const [pageId, setPageId] = useState<string | undefined>(initialPageId)
  const [device, setDevice] = useState<DeviceKey>('desktop')
  useEffect(() => {
    if (!site || !workspaceId) return
    listPages(workspaceId, site.id).then((p) => {
      const sorted = sortPages(p, site.pageOrder)
      setPages(sorted)
      setPageId((cur) => cur || initialPageId || sorted[0]?.id)
    })
    listFrozen(workspaceId, site.id).then(setFrozen).catch(() => setFrozen([]))
    return subscribeReusables(workspaceId, setReusables)
  }, [site, workspaceId, initialPageId])
  const page = pages.find((p) => p.id === pageId)
  const html = useMemo(() => (site && page ? previewHtml(site, page, pages, reusables, frozen) : ''), [site, page, pages, reusables, frozen])
  if (!site) return null
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <div className="flex h-12 items-center gap-3 border-b border-border bg-panel px-3">
        <span className="text-[13px] font-semibold">{site.name}</span>
        <Badge>Draft preview</Badge>
        <NativeSelect className="h-8 w-48" value={pageId} onChange={(e) => setPageId(e.target.value)}>
          {pages.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </NativeSelect>
        <div className="mx-auto">
          <DeviceToggle value={device} onChange={setDevice} />
        </div>
        <Button size="sm" variant="outline" onClick={onClose}>
          Close preview
        </Button>
      </div>
      <div className="flex flex-1 justify-center overflow-auto bg-[#0c0c0e] p-4">
        <iframe
          title="Website preview"
          sandbox="allow-popups allow-scripts"
          srcDoc={html}
          className="h-full rounded-lg border border-border bg-white shadow-2xl transition-[width] duration-300"
          style={{ width: device === 'desktop' ? '100%' : VIEWPORT_WIDTHS[device], maxWidth: '100%' }}
        />
      </div>
    </div>
  )
}

export function SaveAsTemplateDialog({ site, open, onOpenChange }: { site: Website; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { workspaceId } = useAuth()
  const [name, setName] = useState(site.name)
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Save as template" description="Reuse this website’s pages and styles when creating new sites.">
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            try {
              const pages = sortPages(await listPages(workspaceId!, site.id), site.pageOrder)
              const seeds = pages.map((p) => {
                let json = p.contentJson
                for (const other of pages) json = json.split(`"pageId":"${other.id}"`).join(`"pageId":"@slug:${other.isHomepage ? '' : other.slug}"`)
                return { name: p.name, slug: p.isHomepage ? '' : p.slug, isHomepage: p.isHomepage, content: JSON.parse(json).content || [] }
              })
              await saveTemplate(workspaceId!, { name, description, category: 'Custom', pagesJson: JSON.stringify(seeds), globalStyles: site.globalStyles || {} })
              toast.success('Template saved')
              onOpenChange(false)
            } catch (err) {
              toast.error(errorMessage(err))
            } finally {
              setBusy(false)
            }
          }}
        >
          <Field label="Template name">
            <Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />
          </Field>
          <Field label="Description">
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} maxLength={300} />
          </Field>
          <DialogFooter>
            <Button type="submit" loading={busy}>
              Save template
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

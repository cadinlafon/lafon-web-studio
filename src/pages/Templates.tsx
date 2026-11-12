import { Copy, Eye, Package, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '@/app/auth'
import { CreateWebsiteDialog, DeviceToggle } from '@/components/sites'
import { Button } from '@/components/ui/button'
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui/card'
import { confirm } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { errorMessage, puckId, timeAgo } from '@/lib/utils'
import { deleteReusable, deleteTemplate, renameReusable, saveReusable, saveTemplate, subscribeReusables, subscribeTemplates, type CustomTemplate } from '@/services/workspace'
import { createConfig } from '@/shared/blocks'
import { cloneWithNewIds, renderDocument } from '@/shared/render'
import { VIEWPORT_WIDTHS } from '@/shared/style'
import { TEMPLATES, type TemplatePage } from '@/shared/templates'
import type { ReusableComponent } from '@/shared/types'

const headless = createConfig()

function templateHtml(name: string, pages: TemplatePage[], globalStyles: object | undefined, index = 0) {
  const pageList = pages.map((p, i) => ({ id: `@slug:${p.isHomepage ? '' : p.slug}`, slug: p.slug, isHomepage: !!p.isHomepage, name: p.name, seo: {}, _i: i }))
  const p = pages[index] || pages[0]
  return renderDocument({
    config: headless,
    website: { id: 'tpl', name, globalStyles: globalStyles || {}, seoDefaults: {}, settings: {} },
    page: { ...pageList[index], seo: {} },
    pages: pageList,
    data: { root: { props: {} }, content: (p?.content || []) as never, zones: {} },
    reusables: {},
    mode: 'preview',
    anchorLinks: true,
  })
}

function Thumb({ html }: { html: string }) {
  return (
    <div className="relative aspect-[16/10] overflow-hidden rounded-t-xl border-b border-border bg-white">
      {html ? <iframe title="Template preview" sandbox="" srcDoc={html} tabIndex={-1} aria-hidden loading="lazy" className="pointer-events-none absolute left-0 top-0 h-[400%] w-[400%] origin-top-left scale-25 border-0" /> : <div className="flex h-full items-center justify-center bg-panel-2 text-xs text-subtle">Blank</div>}
    </div>
  )
}

function Preview({ name, pages, globalStyles, onClose, onUse }: { name: string; pages: TemplatePage[]; globalStyles?: object; onClose: () => void; onUse: () => void }) {
  const [i, setI] = useState(0)
  const [device, setDevice] = useState<keyof typeof VIEWPORT_WIDTHS>('desktop')
  const html = useMemo(() => templateHtml(name, pages, globalStyles, i), [name, pages, globalStyles, i])
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <div className="flex h-12 items-center gap-3 border-b border-border bg-panel px-3">
        <span className="text-[13px] font-semibold">{name}</span>
        {pages.length > 1 &&
          pages.map((p, j) => (
            <Button key={j} size="xs" variant={i === j ? 'secondary' : 'ghost'} onClick={() => setI(j)}>
              {p.name}
            </Button>
          ))}
        <div className="mx-auto">
          <DeviceToggle value={device} onChange={setDevice} />
        </div>
        <Button size="sm" onClick={onUse}>
          Use template
        </Button>
        <Button size="sm" variant="outline" onClick={onClose}>
          Close
        </Button>
      </div>
      <div className="flex flex-1 justify-center overflow-auto bg-[#0c0c0e] p-4">
        <iframe title="Template preview" sandbox="" srcDoc={html} className="h-full rounded-lg border border-border bg-white" style={{ width: device === 'desktop' ? '100%' : VIEWPORT_WIDTHS[device] }} />
      </div>
    </div>
  )
}

export function Templates() {
  const { workspaceId, can } = useAuth()
  const [params, setParams] = useSearchParams()
  const [custom, setCustom] = useState<CustomTemplate[]>([])
  const [reusables, setReusables] = useState<ReusableComponent[]>([])
  const [useTpl, setUseTpl] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ id: string; name: string; pages: TemplatePage[]; globalStyles?: object } | null>(null)
  useEffect(() => (workspaceId ? subscribeTemplates(workspaceId, setCustom) : undefined), [workspaceId])
  useEffect(() => (workspaceId ? subscribeReusables(workspaceId, setReusables) : undefined), [workspaceId])
  const thumbs = useMemo(() => Object.fromEntries(TEMPLATES.map((t) => [t.id, t.pages[0].content.length ? templateHtml(t.name, t.pages, t.globalStyles) : ''])), [])
  const tab = params.get('tab') || 'templates'
  return (
    <>
      <PageHeader title="Templates" description="Start new websites from a template, and manage reusable components shared across sites." />
      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v })}>
        <TabsList>
          <TabsTrigger value="templates">Templates</TabsTrigger>
          <TabsTrigger value="mine">My templates ({custom.length})</TabsTrigger>
          <TabsTrigger value="components">Reusable components ({reusables.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="templates">
          <div className="grid grid-cols-3 gap-4 max-lg:grid-cols-2 max-sm:grid-cols-1">
            {TEMPLATES.map((t) => (
              <Card key={t.id} className="flex flex-col">
                <Thumb html={thumbs[t.id]} />
                <div className="flex flex-1 flex-col gap-1 p-4">
                  <div className="flex items-center gap-2">
                    <span className="text-[14px] font-semibold">{t.name}</span>
                    <Badge>{t.category}</Badge>
                  </div>
                  <p className="text-[12px] text-muted">{t.description}</p>
                  <p className="text-[11px] text-subtle">
                    {t.pages.length} page{t.pages.length > 1 ? 's' : ''}
                  </p>
                  <div className="mt-auto flex gap-2 pt-3">
                    <Button size="sm" disabled={!can('admin')} onClick={() => setUseTpl(t.id)}>
                      Use template
                    </Button>
                    {t.id !== 'blank' && (
                      <Button size="sm" variant="outline" onClick={() => setPreview({ id: t.id, name: t.name, pages: t.pages, globalStyles: t.globalStyles })}>
                        <Eye /> Preview
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </TabsContent>
        <TabsContent value="mine">
          {custom.length === 0 ? (
            <EmptyState icon={<Plus />} title="No custom templates" description="Open any website’s Settings and choose “Save as template”." />
          ) : (
            <div className="grid grid-cols-3 gap-4 max-lg:grid-cols-2 max-sm:grid-cols-1">
              {custom.map((t) => {
                const pages = JSON.parse(t.pagesJson) as TemplatePage[]
                return (
                  <Card key={t.id} className="flex flex-col">
                    <Thumb html={templateHtml(t.name, pages, t.globalStyles)} />
                    <div className="flex flex-1 flex-col gap-1 p-4">
                      <span className="text-[14px] font-semibold">{t.name}</span>
                      <p className="text-[12px] text-muted">{t.description || `${pages.length} pages`}</p>
                      <div className="mt-auto flex gap-1.5 pt-3">
                        <Button size="sm" disabled={!can('admin')} onClick={() => setUseTpl(`custom:${t.id}`)}>
                          Use
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setPreview({ id: t.id, name: t.name, pages, globalStyles: t.globalStyles })}>
                          <Eye />
                        </Button>
                        <Button size="sm" variant="ghost" aria-label="Duplicate template" disabled={!can('admin')} onClick={() => saveTemplate(workspaceId!, { name: `${t.name} (copy)`, description: t.description, category: t.category, pagesJson: t.pagesJson, globalStyles: t.globalStyles }).then(() => toast.success('Template duplicated'))}>
                          <Copy />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label="Delete template"
                          disabled={!can('admin')}
                          onClick={async () => (await confirm({ title: `Delete template “${t.name}”?`, danger: true, confirmLabel: 'Delete' })) && deleteTemplate(t.id).catch((e) => toast.error(errorMessage(e)))}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </div>
                  </Card>
                )
              })}
            </div>
          )}
        </TabsContent>
        <TabsContent value="components">
          {reusables.length === 0 ? (
            <EmptyState icon={<Package />} title="No reusable components" description="In the editor, select a component and click “Save reusable”. Reusable components can be inserted linked (stay in sync) or as independent copies on any page of any website." />
          ) : (
            <Card className="divide-y divide-border">
              {reusables.map((r) => (
                <div key={r.id} className="flex items-center gap-3 px-4 py-3">
                  <Package className="h-4 w-4 text-muted" />
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium">{r.name}</div>
                    <div className="text-xs text-subtle">
                      {JSON.parse(r.contentJson).type} · updated {timeAgo(r.updatedAt)}
                    </div>
                  </div>
                  <Button size="sm" variant="outline" asChild disabled={!can('editor')}>
                    <Link to={`/component/${r.id}`}>
                      <Pencil /> Edit
                    </Link>
                  </Button>
                  <Button size="sm" variant="ghost" disabled={!can('editor')} onClick={() => { const n = window.prompt('Rename component', r.name); if (n) renameReusable(r.id, n) }}>
                    Rename
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label="Duplicate" disabled={!can('editor')} onClick={() => saveReusable(workspaceId!, `${r.name} (copy)`, cloneWithNewIds(headless, JSON.parse(r.contentJson), puckId)).then(() => toast.success('Duplicated'))}>
                    <Copy />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Delete"
                    disabled={!can('admin')}
                    onClick={async () => (await confirm({ title: `Delete “${r.name}”?`, description: 'Linked instances on pages will show “not found” until replaced. Independent copies are not affected.', danger: true, confirmLabel: 'Delete' })) && deleteReusable(r.id)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </Card>
          )}
        </TabsContent>
      </Tabs>
      <CreateWebsiteDialog open={!!useTpl} onOpenChange={(o) => !o && setUseTpl(null)} templateId={useTpl || undefined} />
      {preview && <Preview name={preview.name} pages={preview.pages} globalStyles={preview.globalStyles} onClose={() => setPreview(null)} onUse={() => (setUseTpl(TEMPLATES.some((t) => t.id === preview.id) ? preview.id : `custom:${preview.id}`), setPreview(null))} />}
    </>
  )
}

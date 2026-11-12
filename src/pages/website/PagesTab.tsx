import { ArrowDown, ArrowUp, Copy, FileText, Home, Lock, MoreHorizontal, Pencil, Plus, Settings2, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '@/app/auth'
import { Button } from '@/components/ui/button'
import { Badge, Card } from '@/components/ui/card'
import { confirm, Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Dropdown, DropdownContent, DropdownItem, DropdownSeparator, DropdownTrigger } from '@/components/ui/dropdown'
import { Field, Input, Switch, Textarea } from '@/components/ui/input'
import { errorMessage, slugify, timeAgo } from '@/lib/utils'
import { hashPagePassword } from '@/services/publishing'
import { createPage, deletePage, duplicatePage, reorderPages, setHomepage, updatePage, validatePageSlug } from '@/services/websites'
import type { Page, Website } from '@/shared/types'
import { AssetInput } from '@/editor/fields/AssetPicker'

export function PagesTab({ site, pages }: { site: Website; pages: Page[] }) {
  const { user, can } = useAuth()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<Page | null>(null)
  const move = async (i: number, dir: -1 | 1) => {
    const order = pages.map((p) => p.id)
    const j = i + dir
    if (j < 0 || j >= order.length || pages[j].isHomepage || pages[i].isHomepage) return
    ;[order[i], order[j]] = [order[j], order[i]]
    await reorderPages(site.id, order).catch((e) => toast.error(errorMessage(e)))
  }
  return (
    <>
      <div className="mb-3 flex items-center justify-between">
        <p className="text-[13px] text-muted">{pages.length} page{pages.length === 1 ? '' : 's'}. The homepage is served at “/”.</p>
        {can('admin') && (
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus /> Add page
          </Button>
        )}
      </div>
      <Card className="divide-y divide-border">
        {pages.map((p, i) => (
          <div key={p.id} className="flex items-center gap-3 px-4 py-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-elevated text-muted">{p.isHomepage ? <Home className="h-4 w-4" /> : <FileText className="h-4 w-4" />}</div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-[13px] font-medium">
                {p.name}
                {p.isHomepage && <Badge variant="primary">Homepage</Badge>}
                {p.protection?.enabled && (
                  <Badge variant="warning">
                    <Lock className="h-3 w-3" /> Password
                  </Badge>
                )}
                {site.settings?.notFoundPageId === p.id && <Badge>404 page</Badge>}
                {p.seo?.noindex && <Badge>noindex</Badge>}
              </div>
              <div className="font-mono text-xs text-subtle">/{p.isHomepage ? '' : `${p.slug}/`}</div>
            </div>
            <span className="text-xs text-subtle max-sm:hidden">Edited {timeAgo(p.updatedAt)}</span>
            {can('admin') && !p.isHomepage && (
              <div className="flex">
                <Button size="icon-sm" variant="ghost" aria-label="Move up" disabled={i <= 1} onClick={() => move(i, -1)}>
                  <ArrowUp />
                </Button>
                <Button size="icon-sm" variant="ghost" aria-label="Move down" disabled={i === pages.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown />
                </Button>
              </div>
            )}
            {can('editor') && (
              <Button size="sm" variant="outline" asChild>
                <Link to={`/editor/${site.id}/${p.id}`}>
                  <Pencil /> Edit
                </Link>
              </Button>
            )}
            <Dropdown>
              <DropdownTrigger asChild>
                <Button size="icon-sm" variant="ghost" aria-label="Page actions">
                  <MoreHorizontal />
                </Button>
              </DropdownTrigger>
              <DropdownContent>
                <DropdownItem icon={<Settings2 />} disabled={!can('admin')} onSelect={() => setEditing(p)}>
                  Page settings & SEO
                </DropdownItem>
                <DropdownItem icon={<Copy />} disabled={!can('admin')} onSelect={() => duplicatePage(site, p, user!.uid, pages).then(() => toast.success('Page duplicated')).catch((e) => toast.error(errorMessage(e)))}>
                  Duplicate
                </DropdownItem>
                <DropdownItem icon={<Home />} disabled={!can('admin') || p.isHomepage} onSelect={() => setHomepage(site, pages, p.id, user!.uid).then(() => toast.success(`${p.name} is now the homepage`)).catch((e) => toast.error(errorMessage(e)))}>
                  Set as homepage
                </DropdownItem>
                <DropdownSeparator />
                <DropdownItem
                  icon={<Trash2 />}
                  danger
                  disabled={!can('admin') || p.isHomepage}
                  onSelect={async () => {
                    if (await confirm({ title: `Delete “${p.name}”?`, description: 'The page and its content will be removed. Published copies stay live until you publish again.', danger: true, confirmLabel: 'Delete page' }))
                      deletePage(site, p).then(() => toast.success('Page deleted')).catch((e) => toast.error(errorMessage(e)))
                  }}
                >
                  Delete
                </DropdownItem>
              </DropdownContent>
            </Dropdown>
          </div>
        ))}
      </Card>
      <AddPageDialog site={site} pages={pages} open={adding} onOpenChange={setAdding} />
      {editing && <PageSettingsDialog site={site} pages={pages} page={editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function AddPageDialog({ site, pages, open, onOpenChange }: { site: Website; pages: Page[]; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { user } = useAuth()
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [touched, setTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const effSlug = touched ? slug : slugify(name)
  const err = name.trim() ? validatePageSlug(effSlug, pages) : null
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Add page">
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!name.trim() || err) return
            setBusy(true)
            try {
              await createPage(site, user!.uid, name, effSlug)
              toast.success('Page added')
              onOpenChange(false)
              setName('')
              setSlug('')
              setTouched(false)
            } catch (er) {
              toast.error(errorMessage(er))
            } finally {
              setBusy(false)
            }
          }}
        >
          <Field label="Page name">
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="About" maxLength={80} />
          </Field>
          <Field label="URL" error={err || undefined} hint={`Visitors will see /${effSlug || '…'}/`}>
            <Input
              value={effSlug}
              onChange={(e) => {
                setTouched(true)
                setSlug(e.target.value)
              }}
              onBlur={() => setSlug(slugify(effSlug))}
              className="font-mono"
            />
          </Field>
          <DialogFooter>
            <Button type="submit" loading={busy} disabled={!name.trim() || !!err}>
              Add page
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function PageSettingsDialog({ site, pages, page, onClose }: { site: Website; pages: Page[]; page: Page; onClose: () => void }) {
  const { user } = useAuth()
  const [name, setName] = useState(page.name)
  const [slug, setSlug] = useState(page.slug)
  const [seo, setSeo] = useState(page.seo || {})
  const [protect, setProtect] = useState(!!page.protection?.enabled)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const slugErr = page.isHomepage ? null : validatePageSlug(slug, pages, page.id)
  const set = (k: keyof typeof seo, v: unknown) => setSeo((s) => ({ ...s, [k]: v }))
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={`${page.name} — settings`} wide>
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault()
            if (slugErr) return
            if (protect && !page.protection?.enabled && password.length < 6) return toast.error('Use a password of at least 6 characters')
            setBusy(true)
            try {
              const protection = !protect ? null : password ? await hashPagePassword(password) : page.protection
              await updatePage(page.id, { name: name.trim() || page.name, slug: page.isHomepage ? '' : slugify(slug), seo, protection }, user!.uid)
              toast.success('Page settings saved — publish to apply them to the live site')
              onClose()
            } catch (er) {
              toast.error(errorMessage(er))
            } finally {
              setBusy(false)
            }
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Page name">
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
            </Field>
            <Field label="URL slug" error={slugErr || undefined} hint={page.isHomepage ? 'The homepage is always at /' : undefined}>
              <Input value={page.isHomepage ? '' : slug} disabled={page.isHomepage} onChange={(e) => setSlug(e.target.value)} onBlur={() => setSlug(slugify(slug))} className="font-mono" />
            </Field>
          </div>
          <div className="border-t border-border pt-4 text-[13px] font-semibold">Search engines</div>
          <Field label="SEO title" hint={`${(seo.title || '').length}/60 — leave empty to use “${page.name} · ${site.seoDefaults?.title || site.name}”`}>
            <Input value={seo.title || ''} onChange={(e) => set('title', e.target.value)} maxLength={120} />
          </Field>
          <Field label="Meta description" hint={`${(seo.description || '').length}/160`}>
            <Textarea value={seo.description || ''} onChange={(e) => set('description', e.target.value)} rows={2} maxLength={320} />
          </Field>
          <Field label="Canonical URL (optional)">
            <Input value={seo.canonicalUrl || ''} onChange={(e) => set('canonicalUrl', e.target.value)} placeholder="https://example.com/page/" />
          </Field>
          <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
            <div>
              <div className="text-[13px] font-medium">Hide from search engines</div>
              <div className="text-xs text-muted">Adds noindex and leaves the page out of the sitemap.</div>
            </div>
            <Switch checked={!!seo.noindex} onChange={(v) => set('noindex', v)} label="noindex" />
          </div>
          <div className="border-t border-border pt-4 text-[13px] font-semibold">Social sharing</div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Share title">
              <Input value={seo.ogTitle || ''} onChange={(e) => set('ogTitle', e.target.value)} />
            </Field>
            <Field label="Share description">
              <Input value={seo.ogDescription || ''} onChange={(e) => set('ogDescription', e.target.value)} />
            </Field>
          </div>
          <Field label="Share image (1200×630 recommended)">
            <AssetInput value={seo.ogImage || ''} onChange={(v) => set('ogImage', typeof v === 'string' ? v : v?.url || '')} websiteId={site.id} />
          </Field>
          <div className="border-t border-border pt-4 text-[13px] font-semibold">Access</div>
          <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
            <div>
              <div className="text-[13px] font-medium">Password protect this page</div>
              <div className="text-xs text-muted">Checked on the server; the page content is never sent until the password is correct.</div>
            </div>
            <Switch checked={protect} onChange={setProtect} label="Password protection" />
          </div>
          {protect && (
            <Field label={page.protection?.enabled ? 'New password (leave empty to keep current)' : 'Password'}>
              <Input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={6} />
            </Field>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={busy} disabled={!!slugErr}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

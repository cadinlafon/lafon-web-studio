import { AlertTriangle, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAuth } from '@/app/auth'
import { deleteWebsiteFlow, SaveAsTemplateDialog } from '@/components/sites'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, Input, NativeSelect, Switch, Textarea } from '@/components/ui/input'
import { errorMessage, slugify } from '@/lib/utils'
import { subscribeAssets } from '@/services/workspace'
import { updateWebsite } from '@/services/websites'
import { DEFAULT_GLOBAL_STYLES, type GlobalStyles } from '@/shared/style'
import type { Asset, Page, Redirect, Website } from '@/shared/types'
import { AssetInput } from '@/editor/fields/AssetPicker'

export const FONT_CHOICES: [string, string][] = [
  ["'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif", 'System sans (Inter if installed)'],
  ["system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", 'Native system UI'],
  ["Georgia, 'Times New Roman', serif", 'Georgia (serif)'],
  ["'Iowan Old Style', 'Palatino Linotype', Palatino, serif", 'Palatino (serif)'],
  ["'Helvetica Neue', Helvetica, Arial, sans-serif", 'Helvetica'],
  ["'Avenir Next', Avenir, 'Segoe UI', sans-serif", 'Avenir'],
  ["ui-monospace, 'SF Mono', Menlo, monospace", 'Monospace'],
]

function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <div className="flex gap-2">
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'} onChange={(e) => onChange(e.target.value)} className="h-9 w-10 cursor-pointer rounded-lg border border-border bg-panel-2 p-1" aria-label={label} />
        <Input value={value} onChange={(e) => onChange(e.target.value)} className="font-mono" />
      </div>
    </Field>
  )
}

export function SettingsTab({ site, pages }: { site: Website; pages: Page[] }) {
  const { can, workspaceId } = useAuth()
  const nav = useNavigate()
  const [s, setS] = useState(site)
  const [busy, setBusy] = useState(false)
  const [tpl, setTpl] = useState(false)
  const [fonts, setFonts] = useState<Asset[]>([])
  useEffect(() => setS(site), [site])
  useEffect(() => (workspaceId ? subscribeAssets(workspaceId, (a) => setFonts(a.filter((x) => x.category === 'font'))) : undefined), [workspaceId])
  const readOnly = !can('admin')
  const g: GlobalStyles = { ...DEFAULT_GLOBAL_STYLES, ...s.globalStyles }
  const setG = (k: keyof GlobalStyles, v: unknown) => setS((x) => ({ ...x, globalStyles: { ...x.globalStyles, [k]: v } }))
  const settings = s.settings || {}
  const setSet = (k: keyof NonNullable<Website['settings']>, v: unknown) => setS((x) => ({ ...x, settings: { ...x.settings, [k]: v } }))
  const seo = s.seoDefaults || {}
  const setSeo = (k: string, v: unknown) => setS((x) => ({ ...x, seoDefaults: { ...x.seoDefaults, [k]: v } }))
  const redirects: Redirect[] = settings.redirects || []
  const fontChoices: [string, string][] = [...FONT_CHOICES, ...(g.customFonts || []).map((f) => [`"${f.family}", system-ui, sans-serif`, `${f.family} (uploaded)`] as [string, string])]

  const save = async () => {
    const slug = slugify(s.slug).replace(/\//g, '-')
    if (!s.name.trim()) return toast.error('Website name is required')
    if (!slug) return toast.error('Website slug is required')
    for (const r of redirects) if (!r.from.startsWith('/') || !r.to) return toast.error('Redirects need a “from” path starting with / and a destination')
    setBusy(true)
    try {
      await updateWebsite(site.id, { name: s.name.trim(), slug, description: s.description, globalStyles: s.globalStyles, seoDefaults: s.seoDefaults, settings: s.settings })
      toast.success('Settings saved. Publish to update the live site.')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <fieldset disabled={readOnly} className="flex flex-col gap-5">
      <Card>
        <CardHeader>
          <CardTitle>General</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Website name">
            <Input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} maxLength={80} />
          </Field>
          <Field label="Site slug" hint="Used in the default published URL before a custom domain is connected.">
            <Input value={s.slug} onChange={(e) => setS({ ...s, slug: e.target.value })} className="font-mono" />
          </Field>
          <Field label="Description" className="sm:col-span-2">
            <Textarea rows={2} value={s.description || ''} onChange={(e) => setS({ ...s, description: e.target.value })} maxLength={300} />
          </Field>
          <Field label="Language code">
            <Input value={settings.language || 'en'} onChange={(e) => setSet('language', e.target.value)} className="font-mono" maxLength={10} />
          </Field>
          <Field label="Custom 404 page">
            <NativeSelect value={settings.notFoundPageId || ''} onChange={(e) => setSet('notFoundPageId', e.target.value || null)}>
              <option value="">Default “Page not found”</option>
              {pages.filter((p) => !p.isHomepage).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2.5 sm:col-span-2">
            <div>
              <div className="text-[13px] font-medium">Privacy-friendly analytics</div>
              <div className="text-xs text-muted">Counts page views on the server. No cookies, no scripts, no IP addresses stored.</div>
            </div>
            <Switch checked={settings.analyticsEnabled !== false} onChange={(v) => setSet('analyticsEnabled', v)} label="Analytics" />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Global styles</CardTitle>
          <CardDescription>Theme colors and fonts used by every component unless overridden.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <ColorInput label="Primary" value={g.primary} onChange={(v) => setG('primary', v)} />
          <ColorInput label="Text on primary" value={g.primaryText} onChange={(v) => setG('primaryText', v)} />
          <ColorInput label="Text" value={g.text} onChange={(v) => setG('text', v)} />
          <ColorInput label="Muted text" value={g.muted} onChange={(v) => setG('muted', v)} />
          <ColorInput label="Background" value={g.background} onChange={(v) => setG('background', v)} />
          <ColorInput label="Surface (cards)" value={g.surface} onChange={(v) => setG('surface', v)} />
          <ColorInput label="Borders" value={g.border} onChange={(v) => setG('border', v)} />
          <Field label="Corner radius">
            <Input value={g.radius} onChange={(e) => setG('radius', e.target.value)} />
          </Field>
          <Field label="Content max width">
            <Input value={g.maxWidth} onChange={(e) => setG('maxWidth', e.target.value)} />
          </Field>
          <Field label="Heading font">
            <NativeSelect value={g.headingFont} onChange={(e) => setG('headingFont', e.target.value)}>
              {fontChoices.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Body font">
            <NativeSelect value={g.bodyFont} onChange={(e) => setG('bodyFont', e.target.value)}>
              {fontChoices.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Add an uploaded font" hint="Upload .woff2/.ttf files in Assets first.">
            <NativeSelect
              value=""
              onChange={(e) => {
                const a = fonts.find((f) => f.id === e.target.value)
                if (!a) return
                const family = a.name.replace(/\.(woff2?|ttf|otf)$/i, '').replace(/[-_]+/g, ' ')
                setG('customFonts', [...(g.customFonts || []).filter((f) => f.url !== a.url), { family, url: a.url }])
              }}
            >
              <option value="">{fonts.length ? 'Choose a font file…' : 'No fonts uploaded'}</option>
              {fonts.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {(g.customFonts || []).length > 0 && (
            <div className="flex flex-wrap gap-2 sm:col-span-3">
              {(g.customFonts || []).map((f) => (
                <span key={f.url} className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs">
                  {f.family}
                  <button type="button" aria-label={`Remove ${f.family}`} onClick={() => setG('customFonts', (g.customFonts || []).filter((x) => x.url !== f.url))} className="text-subtle hover:text-danger cursor-pointer">
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>SEO defaults</CardTitle>
          <CardDescription>Used when a page doesn’t set its own values.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field label="Site title">
            <Input value={seo.title || ''} onChange={(e) => setSeo('title', e.target.value)} />
          </Field>
          <Field label="Default description">
            <Input value={seo.description || ''} onChange={(e) => setSeo('description', e.target.value)} />
          </Field>
          <Field label="Default share image">
            <AssetInput value={seo.ogImage || ''} onChange={(v) => setSeo('ogImage', typeof v === 'string' ? v : v?.url || '')} websiteId={site.id} />
          </Field>
          <Field label="Favicon (PNG, SVG or ICO)">
            <AssetInput value={settings.favicon || ''} onChange={(v) => setSet('favicon', typeof v === 'string' ? v : v?.url || '')} websiteId={site.id} />
          </Field>
          <Field label="robots.txt (leave empty for the default)" className="sm:col-span-2">
            <Textarea rows={3} value={settings.robotsTxt || ''} onChange={(e) => setSet('robotsTxt', e.target.value)} className="font-mono text-xs" placeholder={'User-agent: *\nAllow: /'} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Redirects</CardTitle>
          <CardDescription>Send old URLs to new ones. Applied by the server before pages are served.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          {redirects.map((r, i) => (
            <div key={i} className="flex gap-2">
              <Input value={r.from} placeholder="/old-page" className="font-mono" onChange={(e) => setSet('redirects', redirects.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} />
              <Input value={r.to} placeholder="/new-page/ or https://…" className="font-mono" onChange={(e) => setSet('redirects', redirects.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} />
              <NativeSelect className="w-28" value={r.status} onChange={(e) => setSet('redirects', redirects.map((x, j) => (j === i ? { ...x, status: Number(e.target.value) as 301 | 302 } : x)))}>
                <option value={301}>301</option>
                <option value={302}>302</option>
              </NativeSelect>
              <Button type="button" variant="ghost" size="icon" aria-label="Remove redirect" onClick={() => setSet('redirects', redirects.filter((_, j) => j !== i))}>
                <Trash2 />
              </Button>
            </div>
          ))}
          <div>
            <Button type="button" size="sm" variant="outline" onClick={() => setSet('redirects', [...redirects, { from: '/', to: '/', status: 301 }])}>
              <Plus /> Add redirect
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Custom code</CardTitle>
          <CardDescription>
            <span className="inline-flex items-start gap-1.5 text-warning">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Custom code runs only on the published website (never inside the editor). It can break your layout or introduce security issues — only paste code you trust.
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field label="Custom CSS">
            <Textarea rows={5} value={settings.customCss || ''} onChange={(e) => setSet('customCss', e.target.value)} className="font-mono text-xs" placeholder=".lps-hero { … }" />
          </Field>
          <Field label="HTML in <head>" hint="e.g. verification meta tags.">
            <Textarea rows={3} value={settings.customHeadHtml || ''} onChange={(e) => setSet('customHeadHtml', e.target.value)} className="font-mono text-xs" />
          </Field>
          <Field label="HTML before </body>">
            <Textarea rows={3} value={settings.customBodyHtml || ''} onChange={(e) => setSet('customBodyHtml', e.target.value)} className="font-mono text-xs" />
          </Field>
          <Field label="Custom JavaScript">
            <Textarea rows={4} value={settings.customJs || ''} onChange={(e) => setSet('customJs', e.target.value)} className="font-mono text-xs" />
          </Field>
        </CardContent>
      </Card>

      <div className="sticky bottom-4 flex justify-end">
        <Button onClick={save} loading={busy} className="shadow-lg">
          Save settings
        </Button>
      </div>

      <Card className="border-danger/30">
        <CardHeader>
          <CardTitle>Manage website</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => setTpl(true)}>
            Save as template
          </Button>
          <Button type="button" variant="outline" onClick={() => updateWebsite(site.id, { status: site.status === 'archived' ? (site.currentDeploymentId ? 'published' : 'draft') : 'archived' }).catch((e) => toast.error(errorMessage(e)))}>
            {site.status === 'archived' ? 'Unarchive' : 'Archive'}
          </Button>
          <Button type="button" variant="danger" disabled={!can('owner')} onClick={() => deleteWebsiteFlow(site, setBusy, () => nav('/websites'))}>
            Delete website
          </Button>
        </CardContent>
      </Card>
      <SaveAsTemplateDialog site={site} open={tpl} onOpenChange={setTpl} />
    </fieldset>
  )
}

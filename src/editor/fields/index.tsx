/* eslint-disable @typescript-eslint/no-explicit-any */
import { createUsePuck, type CustomFieldRender } from '@puckeditor/core'
import { ChevronDown, Monitor, RotateCcw, Smartphone, Tablet } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { ICON_NAMES } from '@/shared/blocks'
import { ICONS } from '@/shared/blocks/icons'
import type { FieldRenderers } from '@/shared/blocks/fields'
import { VIEWPORT_WIDTHS, type Device, type ResponsiveStyle, type StyleSet } from '@/shared/style'
import type { LinkValue } from '@/shared/types'
import { useEditorEnv } from '../context'
import { FontSelect, siteFontChoices } from '../fonts'
import { richtextExtras } from '../RichToolbar'
import { fontLabel } from '@/shared/fonts'
import { AssetInput } from './AssetPicker'

const usePuck = createUsePuck()

const inputCls = 'h-8 w-full rounded-md border border-border bg-panel-2 px-2 text-[12px] text-foreground placeholder:text-subtle focus:border-primary focus:outline-none'

function Label({ children }: { children: ReactNode }) {
  return <div className="mb-1 text-[11px] font-medium text-muted">{children}</div>
}

export function ColorControl({ value, onChange, placeholder = 'Default' }: { value: string | undefined; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="flex gap-1.5">
      <label className="relative h-8 w-8 shrink-0 cursor-pointer overflow-hidden rounded-md border border-border" style={{ background: value || 'repeating-conic-gradient(#333 0% 25%, #222 0% 50%) 50% / 8px 8px' }}>
        <input type="color" className="absolute inset-0 cursor-pointer opacity-0" value={/^#[0-9a-f]{6}$/i.test(value || '') ? value : '#000000'} onChange={(e) => onChange(e.target.value)} aria-label="Pick color" />
      </label>
      <input className={inputCls} value={value || ''} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

function deviceFromWidth(w: number | '100%'): Device {
  if (typeof w !== 'number') return 'base'
  if (w <= VIEWPORT_WIDTHS.mobile + 10) return 'mobile'
  if (w <= VIEWPORT_WIDTHS.tablet + 10) return 'tablet'
  return 'base'
}

function Section({ title, children, defaultOpen = false, active }: { title: string; children: ReactNode; defaultOpen?: boolean; active?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="border-t border-border first:border-t-0">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between py-2 text-[12px] font-semibold text-foreground cursor-pointer">
        <span className="flex items-center gap-1.5">
          {title}
          {active && <span className="h-1.5 w-1.5 rounded-full bg-primary" title="Has custom values" />}
        </span>
        <ChevronDown className={cn('h-3.5 w-3.5 text-muted transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="grid grid-cols-2 gap-2 pb-3">{children}</div>}
    </div>
  )
}

const SECTIONS: Record<string, (keyof StyleSet)[]> = {
  Layout: ['width', 'maxWidth', 'minHeight', 'align', 'columns', 'gap', 'hidden'],
  Spacing: ['padding', 'margin'],
  Typography: ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'textAlign', 'textTransform', 'color'],
  Background: ['bgColor', 'bgGradient', 'bgImage', 'bgSize', 'bgPosition', 'overlay'],
  Border: ['borderWidth', 'borderStyle', 'borderColor', 'radius'],
  Effects: ['shadow', 'opacity'],
}

/** Responsive style editor. The device tab follows the canvas viewport; values cascade desktop → tablet → mobile. */
function StyleField({ value, onChange, field, readOnly }: Parameters<CustomFieldRender<ResponsiveStyle>>[0]) {
  const viewportWidth = usePuck((s) => s.appState.ui.viewports.current.width)
  const [override, setOverride] = useState<Device | null>(null)
  const device = override ?? deviceFromWidth(viewportWidth)
  const { websiteId, globalStyles } = useEditorEnv()
  const style: ResponsiveStyle = value || {}
  const set: StyleSet = style[device] || {}
  const inherited: StyleSet = device === 'base' ? {} : device === 'tablet' ? style.base || {} : { ...style.base, ...style.tablet }
  const update = (k: keyof StyleSet, v: unknown) => {
    const next = { ...set } as Record<string, unknown>
    if (v === '' || v === undefined || v === null) delete next[k]
    else next[k] = v
    onChange({ ...style, [device]: next })
  }
  const showColumns = !!(field as any).metadata?.columns
  const text = (k: keyof StyleSet, label: string, ph?: string, span = false) => (
    <div className={span ? 'col-span-2' : ''}>
      <Label>{label}</Label>
      <input disabled={readOnly} className={inputCls} value={(set[k] as string) ?? ''} placeholder={(inherited[k] as string) || ph} onChange={(e) => update(k, e.target.value)} />
    </div>
  )
  const select = (k: keyof StyleSet, label: string, opts: [string, string][]) => (
    <div>
      <Label>{label}</Label>
      <select disabled={readOnly} className={inputCls} value={(set[k] as string) ?? ''} onChange={(e) => update(k, e.target.value)}>
        <option value="">{inherited[k] ? `Inherit (${inherited[k]})` : 'Default'}</option>
        {opts.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  )
  const color = (k: keyof StyleSet, label: string) => (
    <div className="col-span-2">
      <Label>{label}</Label>
      <ColorControl value={set[k] as string} placeholder={(inherited[k] as string) || 'Default'} onChange={(v) => update(k, v)} />
    </div>
  )
  const has = (keys: (keyof StyleSet)[]) => keys.some((k) => set[k] !== undefined && set[k] !== '')
  const devices: [Device, typeof Monitor, string][] = [
    ['base', Monitor, 'Desktop'],
    ['tablet', Tablet, 'Tablet'],
    ['mobile', Smartphone, 'Mobile'],
  ]
  return (
    <div className="flex flex-col">
      <div className="mb-2 flex items-center gap-1">
        {devices.map(([d, Icon, label]) => (
          <button
            type="button"
            key={d}
            onClick={() => setOverride(d)}
            className={cn('flex flex-1 items-center justify-center gap-1 rounded-md py-1 text-[11px] cursor-pointer', device === d ? 'bg-primary/15 text-primary' : 'text-muted hover:bg-panel-2')}
            title={`Edit ${label} styles`}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
            {Object.keys(style[d] || {}).length > 0 && <span className="h-1 w-1 rounded-full bg-current" />}
          </button>
        ))}
        {Object.keys(set).length > 0 && (
          <button type="button" title="Reset this device" onClick={() => onChange({ ...style, [device]: {} })} className="rounded-md p-1 text-muted hover:text-foreground cursor-pointer">
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {device !== 'base' && <p className="mb-1 text-[11px] text-subtle">Only overrides for {device}. Empty fields inherit larger screens.</p>}
      <Section title="Layout" active={has(SECTIONS.Layout)} defaultOpen={device !== 'base'}>
        {text('width', 'Width', 'auto')}
        {text('maxWidth', 'Max width', 'none')}
        {text('minHeight', 'Min height')}
        {select('align', 'Block align', [['left', 'Left'], ['center', 'Center'], ['right', 'Right']])}
        {showColumns && (
          <div>
            <Label>Columns</Label>
            <input type="number" min={1} max={12} className={inputCls} value={set.columns ?? ''} placeholder={String(inherited.columns ?? '')} onChange={(e) => update('columns', e.target.value ? Number(e.target.value) : '')} />
          </div>
        )}
        {text('gap', 'Gap', '16px')}
        <label className="col-span-2 flex items-center gap-2 text-[12px] text-muted">
          <input type="checkbox" checked={!!set.hidden} onChange={(e) => update('hidden', e.target.checked || '')} />
          Hide on {device === 'base' ? 'all devices (desktop and down)' : device}
        </label>
      </Section>
      <Section title="Spacing" active={has(SECTIONS.Spacing)}>
        {text('padding', 'Padding', 'e.g. 24px 16px', true)}
        {text('margin', 'Margin', 'e.g. 0 auto', true)}
      </Section>
      <Section title="Typography" active={has(SECTIONS.Typography)}>
        <div className="col-span-2">
          <Label>Font</Label>
          <FontSelect disabled={readOnly} value={set.fontFamily} extra={siteFontChoices(globalStyles)} placeholder={inherited.fontFamily ? `Inherit (${fontLabel(inherited.fontFamily)})` : 'Default'} onChange={(v) => update('fontFamily', v)} />
        </div>
        {text('fontSize', 'Size', 'e.g. 18px')}
        {select('fontWeight', 'Weight', [['300', 'Light'], ['400', 'Regular'], ['500', 'Medium'], ['600', 'Semibold'], ['700', 'Bold'], ['800', 'Extra bold']])}
        {text('lineHeight', 'Line height', 'e.g. 1.5')}
        {text('letterSpacing', 'Letter spacing', 'e.g. 0.02em')}
        {select('textAlign', 'Align', [['left', 'Left'], ['center', 'Center'], ['right', 'Right'], ['justify', 'Justify']])}
        {select('textTransform', 'Case', [['none', 'None'], ['uppercase', 'UPPERCASE'], ['lowercase', 'lowercase'], ['capitalize', 'Capitalize']])}
        {color('color', 'Text color')}
      </Section>
      <Section title="Background" active={has(SECTIONS.Background)}>
        {color('bgColor', 'Color')}
        {text('bgGradient', 'Gradient', 'linear-gradient(135deg, #6d28d9, #db2777)', true)}
        <div className="col-span-2">
          <Label>Image</Label>
          <AssetInput value={set.bgImage || ''} onChange={(v) => update('bgImage', typeof v === 'string' ? v : v?.url)} websiteId={websiteId} readOnly={readOnly} />
        </div>
        {select('bgSize', 'Size', [['cover', 'Cover'], ['contain', 'Contain'], ['auto', 'Auto']])}
        {select('bgPosition', 'Position', [['center', 'Center'], ['top', 'Top'], ['bottom', 'Bottom'], ['left', 'Left'], ['right', 'Right']])}
        {color('overlay', 'Overlay (e.g. rgba(0,0,0,.4))')}
      </Section>
      <Section title="Border" active={has(SECTIONS.Border)}>
        {text('borderWidth', 'Width', '1px')}
        {select('borderStyle', 'Style', [['none', 'None'], ['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']])}
        {color('borderColor', 'Color')}
        {text('radius', 'Radius', 'e.g. 12px', true)}
      </Section>
      <Section title="Effects" active={has(SECTIONS.Effects)}>
        {select('shadow', 'Shadow', [['none', 'None'], ['sm', 'Small'], ['md', 'Medium'], ['lg', 'Large'], ['xl', 'Extra large']])}
        <div>
          <Label>Opacity</Label>
          <input type="number" min={0} max={1} step={0.05} className={inputCls} value={set.opacity ?? ''} placeholder="1" onChange={(e) => update('opacity', e.target.value === '' ? '' : Number(e.target.value))} />
        </div>
      </Section>
    </div>
  )
}

function FieldShell({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && <div className="text-[12px] font-medium text-foreground/90">{label}</div>}
      {children}
    </div>
  )
}

function LinkField({ value, onChange, field, readOnly }: Parameters<CustomFieldRender<LinkValue | null>>[0]) {
  const { pages } = useEditorEnv()
  const v: LinkValue = value && typeof value === 'object' ? value : { kind: 'url', url: typeof value === 'string' ? value : '' }
  return (
    <FieldShell label={field.label}>
      <div className="flex gap-1 rounded-md bg-panel-2 p-0.5">
        {(['page', 'url'] as const).map((k) => (
          <button
            key={k}
            type="button"
            disabled={readOnly}
            onClick={() => onChange(k === 'page' ? { kind: 'page', pageId: pages[0]?.id || '' } : { kind: 'url', url: '' })}
            className={cn('flex-1 rounded py-1 text-[11px] cursor-pointer', v.kind === k ? 'bg-elevated text-foreground' : 'text-muted')}
          >
            {k === 'page' ? 'Page' : 'URL / anchor'}
          </button>
        ))}
      </div>
      {v.kind === 'page' ? (
        <div className="flex gap-1.5">
          <select disabled={readOnly} className={inputCls} value={v.pageId} onChange={(e) => onChange({ ...v, pageId: e.target.value })}>
            {pages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <input disabled={readOnly} className={cn(inputCls, 'w-24')} placeholder="#anchor" value={v.anchor || ''} onChange={(e) => onChange({ ...v, anchor: e.target.value })} />
        </div>
      ) : (
        <>
          <input disabled={readOnly} className={inputCls} placeholder="https://…, #section, mailto:…" value={v.url} onChange={(e) => onChange({ ...v, url: e.target.value })} />
          <label className="flex items-center gap-2 text-[11px] text-muted">
            <input type="checkbox" checked={!!v.newTab} onChange={(e) => onChange({ ...v, newTab: e.target.checked })} /> Open in a new tab
          </label>
        </>
      )}
    </FieldShell>
  )
}

function IconField({ value, onChange, field }: Parameters<CustomFieldRender<string>>[0]) {
  const [q, setQ] = useState('')
  return (
    <FieldShell label={field.label}>
      <input className={inputCls} placeholder="Search icons" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="grid max-h-40 grid-cols-7 gap-1 overflow-y-auto">
        {ICON_NAMES.filter((n) => n.includes(q.toLowerCase())).map((n) => {
          const I = ICONS[n]
          return (
            <button key={n} type="button" title={n} onClick={() => onChange(n)} className={cn('flex h-8 items-center justify-center rounded-md cursor-pointer', value === n ? 'bg-primary/20 text-primary' : 'text-muted hover:bg-panel-2')}>
              <I size={16} />
            </button>
          )
        })}
      </div>
    </FieldShell>
  )
}

function ReusableField({ value, onChange, field }: Parameters<CustomFieldRender<string>>[0]) {
  const { reusables } = useEditorEnv()
  return (
    <FieldShell label={field.label}>
      <select className={inputCls} value={value || ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose…</option>
        {reusables.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
      <p className="text-[11px] text-subtle">Linked: edits to the reusable component update every page that uses it.</p>
    </FieldShell>
  )
}

export const fieldRenderers: FieldRenderers = {
  richtext: richtextExtras,
  style: (p) => (
    <FieldShell label={p.field.label}>
      <StyleField {...(p as any)} />
    </FieldShell>
  ),
  color: ({ value, onChange, field }) => (
    <FieldShell label={field.label}>
      <ColorControl value={value} onChange={onChange} />
    </FieldShell>
  ),
  asset: function AssetFieldRender({ value, onChange, field, readOnly }) {
    const { websiteId } = useEditorEnv()
    return (
      <FieldShell label={field.label}>
        <AssetInput value={value} onChange={onChange} accept={((field as any).metadata?.accept as never) || 'image'} websiteId={websiteId} readOnly={readOnly} />
      </FieldShell>
    )
  },
  link: (p) => <LinkField {...(p as any)} />,
  icon: (p) => <IconField {...(p as any)} />,
  reusable: (p) => <ReusableField {...(p as any)} />,
}

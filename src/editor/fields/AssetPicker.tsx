import { Crop, FileText, Film, ImageIcon, Search, Type, Upload, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/app/auth'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Field, Input, NativeSelect } from '@/components/ui/input'
import { cn, errorMessage, formatBytes } from '@/lib/utils'
import { ACCEPT, cropToFile, uploadAsset } from '@/services/assets'
import { subscribeAssets } from '@/services/workspace'
import type { AssetValue } from '@/shared/blocks'
import type { Asset } from '@/shared/types'

export function assetToValue(a: Asset, alt?: string): AssetValue {
  return a.category === 'image' ? { url: a.url, alt: alt ?? '', width: a.dimensions?.width, height: a.dimensions?.height, variants: a.variants?.map((v) => ({ width: v.width, url: v.url })) } : a.url
}
export const valueUrl = (v: AssetValue) => (!v ? '' : typeof v === 'string' ? v : v.url)

export function AssetThumb({ asset, className }: { asset: Asset; className?: string }) {
  if (asset.category === 'image') return <img src={asset.variants?.[0]?.url || asset.url} alt="" className={cn('h-full w-full object-cover', className)} loading="lazy" />
  const Icon = asset.category === 'video' ? Film : asset.category === 'font' ? Type : FileText
  return (
    <div className={cn('flex h-full w-full items-center justify-center bg-elevated text-muted', className)}>
      <Icon className="h-6 w-6" />
    </div>
  )
}

/** Upload files to the workspace library with per-file error toasts. */
export function useUploader(websiteId: string | null, onUploaded?: (a: Asset[]) => void) {
  const [busy, setBusy] = useState(false)
  const { can, workspaceId } = useAuth()
  const upload = async (files: File[]) => {
    if (!files.length || !can('editor')) return []
    setBusy(true)
    const done: Asset[] = []
    for (const f of files) {
      try {
        done.push(await uploadAsset(f, { workspaceId: workspaceId!, websiteId }))
      } catch (err) {
        toast.error(`${f.name}: ${errorMessage(err)}`)
      }
    }
    setBusy(false)
    if (done.length) {
      toast.success(`Uploaded ${done.length} file${done.length > 1 ? 's' : ''}`)
      onUploaded?.(done)
    }
    return done
  }
  return { upload, busy, canUpload: can('editor') }
}

export function UploadButton({ websiteId, onUploaded, accept = ACCEPT, size = 'sm', label = 'Upload' }: { websiteId: string | null; onUploaded?: (a: Asset[]) => void; accept?: string; size?: 'sm' | 'default'; label?: string }) {
  const ref = useRef<HTMLInputElement>(null)
  const { upload, busy, canUpload } = useUploader(websiteId, onUploaded)
  return (
    <>
      <input
        ref={ref}
        type="file"
        multiple
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const files = [...(e.target.files || [])]
          e.target.value = ''
          upload(files)
        }}
      />
      <Button type="button" size={size} variant="outline" loading={busy} disabled={!canUpload} onClick={() => ref.current?.click()}>
        <Upload /> {label}
      </Button>
    </>
  )
}

const hasFiles = (e: React.DragEvent) => [...(e.dataTransfer?.types || [])].includes('Files')

/** Wrap any area so files dragged from the desktop are uploaded when dropped on it. */
export function FileDropZone({ websiteId, onUploaded, children, className, hint = 'Drop files to upload' }: { websiteId: string | null; onUploaded?: (a: Asset[]) => void; children: React.ReactNode; className?: string; hint?: string }) {
  const { upload, busy, canUpload } = useUploader(websiteId, onUploaded)
  const [over, setOver] = useState(0)
  if (!canUpload) return <div className={className}>{children}</div>
  return (
    <div
      className={cn('relative', className)}
      onDragEnter={(e) => hasFiles(e) && (e.preventDefault(), setOver((n) => n + 1))}
      onDragOver={(e) => hasFiles(e) && (e.preventDefault(), (e.dataTransfer.dropEffect = 'copy'))}
      onDragLeave={(e) => hasFiles(e) && setOver((n) => Math.max(0, n - 1))}
      onDrop={(e) => {
        if (!hasFiles(e)) return
        e.preventDefault()
        setOver(0)
        upload([...e.dataTransfer.files])
      }}
    >
      {children}
      {(over > 0 || busy) && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-primary bg-primary/10 text-[13px] font-medium text-primary backdrop-blur-[1px]">
          <Upload className="h-5 w-5" />
          {busy ? 'Uploading…' : hint}
        </div>
      )}
    </div>
  )
}

export function CropDialog({ asset, onClose, onCropped }: { asset: Asset; onClose: () => void; onCropped?: (a: Asset) => void }) {
  const { workspaceId } = useAuth()
  const [aspect, setAspect] = useState<number | null>(16 / 9)
  const [zoom, setZoom] = useState(1)
  const [offset, setOffset] = useState({ x: 0.5, y: 0.5 })
  const [busy, setBusy] = useState(false)
  const W = asset.dimensions?.width || 1600
  const H = asset.dimensions?.height || 900
  const a = aspect ?? W / H
  // Crop rect in natural pixels: largest rect of aspect `a` scaled by 1/zoom, positioned by offset.
  let cw = W
  let ch = W / a
  if (ch > H) {
    ch = H
    cw = H * a
  }
  cw /= zoom
  ch /= zoom
  const rect = { x: Math.round((W - cw) * offset.x), y: Math.round((H - ch) * offset.y), w: Math.round(cw), h: Math.round(ch) }
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Crop image" description="The original is kept; the crop is saved as a new asset." wide>
        <div
          className="relative mx-auto select-none overflow-hidden rounded-lg bg-black"
          style={{ aspectRatio: `${W}/${H}`, maxHeight: 420 }}
          onPointerDown={(e) => {
            ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
            drag.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y }
          }}
          onPointerMove={(e) => {
            if (!drag.current) return
            const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
            const dx = (e.clientX - drag.current.x) / Math.max(1, box.width - (box.width * cw) / W)
            const dy = (e.clientY - drag.current.y) / Math.max(1, box.height - (box.height * ch) / H)
            setOffset({ x: Math.min(1, Math.max(0, drag.current.ox + dx)), y: Math.min(1, Math.max(0, drag.current.oy + dy)) })
          }}
          onPointerUp={() => (drag.current = null)}
        >
          <img src={asset.url} alt="" crossOrigin="anonymous" className="h-full w-full object-fill opacity-40" draggable={false} />
          <div
            className="absolute cursor-move overflow-hidden border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,.35)]"
            style={{ left: `${(rect.x / W) * 100}%`, top: `${(rect.y / H) * 100}%`, width: `${(rect.w / W) * 100}%`, height: `${(rect.h / H) * 100}%` }}
          />
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <Field label="Aspect ratio">
            <NativeSelect value={aspect === null ? 'free' : String(aspect)} onChange={(e) => setAspect(e.target.value === 'free' ? null : Number(e.target.value))}>
              <option value={String(16 / 9)}>16:9</option>
              <option value={String(4 / 3)}>4:3</option>
              <option value="1">Square</option>
              <option value={String(3 / 4)}>Portrait 3:4</option>
              <option value={String(1200 / 630)}>Social share (1.91:1)</option>
              <option value="free">Original</option>
            </NativeSelect>
          </Field>
          <Field label={`Zoom (${zoom.toFixed(1)}×)`}>
            <input type="range" min={1} max={4} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="mt-2 accent-[var(--color-primary)]" />
          </Field>
        </div>
        <p className="mt-2 text-xs text-subtle">Drag on the image to position the crop. Output: {rect.w}×{rect.h}px</p>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={busy}
            onClick={async () => {
              setBusy(true)
              try {
                const file = await cropToFile(asset.url, rect, asset.filename)
                const created = await uploadAsset(file, { workspaceId: workspaceId!, websiteId: asset.websiteId, name: `${asset.name} (cropped)` })
                toast.success('Cropped image saved')
                onCropped?.(created)
                onClose()
              } catch (e) {
                toast.error(errorMessage(e))
              } finally {
                setBusy(false)
              }
            }}
          >
            <Crop /> Save crop
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function AssetLibraryDialog({ open, onOpenChange, onSelect, accept = 'image', websiteId }: { open: boolean; onOpenChange: (o: boolean) => void; onSelect: (a: Asset) => void; accept?: 'image' | 'video' | 'font' | 'any'; websiteId: string | null }) {
  const { workspaceId } = useAuth()
  const [assets, setAssets] = useState<Asset[]>([])
  const [q, setQ] = useState('')
  const [scope, setScope] = useState<'site' | 'all'>(websiteId ? 'site' : 'all')
  const [crop, setCrop] = useState<Asset | null>(null)
  useEffect(() => (workspaceId && open ? subscribeAssets(workspaceId, setAssets) : undefined), [workspaceId, open])
  const list = assets.filter(
    (a) =>
      (accept === 'any' || a.category === accept) &&
      (scope === 'all' || a.websiteId === websiteId || a.websiteId === null) &&
      (!q || a.name.toLowerCase().includes(q.toLowerCase())),
  )
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Asset library" wide>
        <div className="mb-3 flex flex-wrap gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
            <Input className="pl-9" placeholder="Search assets" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          {websiteId && (
            <NativeSelect className="w-44" value={scope} onChange={(e) => setScope(e.target.value as never)}>
              <option value="site">This site + global</option>
              <option value="all">All workspace assets</option>
            </NativeSelect>
          )}
          <UploadButton websiteId={websiteId} size="default" onUploaded={(a) => a.length === 1 && (accept === 'any' || a[0].category === accept) && onSelect(a[0])} />
        </div>
        {list.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border py-12 text-sm text-muted">
            <ImageIcon className="h-6 w-6" /> No {accept === 'any' ? '' : accept} assets yet — upload one.
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-3 max-sm:grid-cols-2">
            {list.map((a) => (
              <div key={a.id} className="group relative overflow-hidden rounded-lg border border-border">
                <button type="button" className="block aspect-square w-full cursor-pointer" onClick={() => onSelect(a)} title={a.name}>
                  <AssetThumb asset={a} />
                </button>
                <div className="truncate px-2 py-1.5 text-[11px] text-muted">
                  {a.name} · {formatBytes(a.fileSize)}
                </div>
                {a.category === 'image' && a.fileType !== 'image/svg+xml' && (
                  <button type="button" onClick={() => setCrop(a)} className="absolute right-1.5 top-1.5 hidden rounded-md bg-black/70 p-1.5 text-white group-hover:block cursor-pointer" aria-label={`Crop ${a.name}`}>
                    <Crop className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
        {crop && <CropDialog asset={crop} onClose={() => setCrop(null)} onCropped={(a) => onSelect(a)} />}
      </DialogContent>
    </Dialog>
  )
}

/** Compact asset input: preview + choose/replace/remove + optional URL paste. */
export function AssetInput({ value, onChange, accept = 'image', websiteId, readOnly }: { value: AssetValue; onChange: (v: AssetValue) => void; accept?: 'image' | 'video' | 'font' | 'any'; websiteId: string | null; readOnly?: boolean }) {
  const [open, setOpen] = useState(false)
  const url = valueUrl(value)
  return (
    <div className="flex flex-col gap-2">
      {url && accept === 'image' ? (
        <div className="relative overflow-hidden rounded-lg border border-border bg-[repeating-conic-gradient(#222_0%_25%,#2a2a2a_0%_50%)] [background-size:16px_16px]">
          <img src={url} alt="" className="max-h-36 w-full object-contain" />
          {!readOnly && (
            <button type="button" onClick={() => onChange('')} className="absolute right-1.5 top-1.5 rounded-md bg-black/70 p-1 text-white cursor-pointer" aria-label="Remove image">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ) : url ? (
        <div className="flex items-center gap-2 truncate rounded-lg border border-border px-2 py-1.5 text-xs text-muted">
          <span className="flex-1 truncate">{url}</span>
          {!readOnly && (
            <button type="button" onClick={() => onChange('')} aria-label="Remove" className="cursor-pointer">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ) : null}
      {!readOnly && (
        <div className="flex gap-1.5">
          <Button type="button" size="xs" variant="secondary" onClick={() => setOpen(true)}>
            {url ? 'Replace' : 'Choose'}
          </Button>
          <Input
            className="h-7 text-xs"
            placeholder="…or paste a URL"
            defaultValue=""
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                const v = (e.target as HTMLInputElement).value.trim()
                if (/^https?:\/\//.test(v)) onChange(accept === 'image' ? { url: v, alt: '' } : v)
                ;(e.target as HTMLInputElement).value = ''
              }
            }}
          />
        </div>
      )}
      <AssetLibraryDialog
        open={open}
        onOpenChange={setOpen}
        accept={accept}
        websiteId={websiteId}
        onSelect={(a) => {
          onChange(assetToValue(a, typeof value === 'object' && value ? value.alt : undefined))
          setOpen(false)
        }}
      />
    </div>
  )
}

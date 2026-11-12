import { Copy, Crop, Image as ImageIcon, Pencil, Search, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/app/auth'
import { EmptyState, PageHeader } from '@/components/ui/card'
import { confirm } from '@/components/ui/dialog'
import { Input, NativeSelect } from '@/components/ui/input'
import { AssetThumb, CropDialog, FileDropZone, UploadButton } from '@/editor/fields/AssetPicker'
import { useWebsites } from '@/hooks/data'
import { errorMessage, formatBytes, timeAgo } from '@/lib/utils'
import { deleteAsset, moveAsset, renameAsset, subscribeAssets } from '@/services/workspace'
import type { Asset, AssetCategory } from '@/shared/types'

export function Assets() {
  const { workspaceId, can } = useAuth()
  const { sites } = useWebsites()
  const [assets, setAssets] = useState<Asset[] | null>(null)
  const [q, setQ] = useState('')
  const [cat, setCat] = useState<AssetCategory | 'all'>('all')
  const [site, setSite] = useState<string>('all')
  const [uploadTo, setUploadTo] = useState<string>('')
  const [crop, setCrop] = useState<Asset | null>(null)
  useEffect(() => (workspaceId ? subscribeAssets(workspaceId, setAssets) : undefined), [workspaceId])
  const list = (assets || []).filter((a) => (cat === 'all' || a.category === cat) && (site === 'all' || (site === 'global' ? a.websiteId === null : a.websiteId === site)) && (!q || a.name.toLowerCase().includes(q.toLowerCase())))
  const siteName = (id: string | null) => (id ? sites?.find((s) => s.id === id)?.name || 'Deleted site' : 'Global')
  return (
    <>
      <PageHeader
        title="Assets"
        description="Images, videos, fonts and files. Drag files from your computer anywhere onto this page to upload. Global assets are available to every website."
        actions={
          <div className="flex items-center gap-2">
            <NativeSelect className="h-8 w-44" value={uploadTo} onChange={(e) => setUploadTo(e.target.value)} aria-label="Upload destination">
              <option value="">Upload as global</option>
              {(sites || []).map((s) => (
                <option key={s.id} value={s.id}>
                  Upload to {s.name}
                </option>
              ))}
            </NativeSelect>
            <UploadButton websiteId={uploadTo || null} size="default" label="Upload files" />
          </div>
        }
      />
      <div className="mb-5 flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
          <Input className="pl-9" placeholder="Search assets" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <NativeSelect className="w-36" value={cat} onChange={(e) => setCat(e.target.value as never)} aria-label="Category">
          <option value="all">All types</option>
          <option value="image">Images</option>
          <option value="video">Videos</option>
          <option value="font">Fonts</option>
          <option value="document">Documents</option>
        </NativeSelect>
        <NativeSelect className="w-44" value={site} onChange={(e) => setSite(e.target.value)} aria-label="Website">
          <option value="all">All websites</option>
          <option value="global">Global only</option>
          {(sites || []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      <FileDropZone websiteId={uploadTo || null} className="min-h-[50vh]" hint={`Drop to upload ${uploadTo ? `to ${siteName(uploadTo)}` : 'as global assets'}`}>
      {assets && list.length === 0 ? (
        <EmptyState icon={<ImageIcon />} title={assets.length ? 'No assets match' : 'No assets yet'} description="Upload PNG, JPG, WebP, GIF, AVIF, SVG, MP4/WebM, WOFF2/TTF/OTF or PDF files." />
      ) : (
        <div className="grid grid-cols-5 gap-3 max-xl:grid-cols-4 max-md:grid-cols-2">
          {list.map((a) => (
            <div key={a.id} className="group overflow-hidden rounded-xl border border-border bg-panel">
              <div className="relative aspect-square bg-[repeating-conic-gradient(#1c1c1f_0%_25%,#222226_0%_50%)] [background-size:16px_16px]">
                <AssetThumb asset={a} className={a.fileType === 'image/svg+xml' ? 'object-contain p-4' : ''} />
                <div className="absolute right-1.5 top-1.5 hidden gap-1 group-hover:flex">
                  <button className="rounded-md bg-black/70 p-1.5 text-white cursor-pointer" aria-label="Copy URL" onClick={() => navigator.clipboard.writeText(a.url).then(() => toast.success('URL copied'))}>
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                  {can('editor') && a.category === 'image' && a.fileType !== 'image/svg+xml' && (
                    <button className="rounded-md bg-black/70 p-1.5 text-white cursor-pointer" aria-label="Crop" onClick={() => setCrop(a)}>
                      <Crop className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {can('editor') && (
                    <button className="rounded-md bg-black/70 p-1.5 text-white cursor-pointer" aria-label="Rename" onClick={() => { const n = window.prompt('Rename asset', a.name); if (n?.trim()) renameAsset(a.id, n).catch((e) => toast.error(errorMessage(e))) }}>
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  )}
                  {can('admin') && (
                    <button
                      className="rounded-md bg-black/70 p-1.5 text-white cursor-pointer"
                      aria-label="Delete"
                      onClick={async () => {
                        if (await confirm({ title: `Delete “${a.name}”?`, description: 'The file is removed from storage. Pages and published sites that use it will show a broken image until you replace it.', danger: true, confirmLabel: 'Delete file' }))
                          deleteAsset(a.id).then(() => toast.success('Asset deleted')).catch((e) => toast.error(errorMessage(e)))
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div className="p-2.5">
                <div className="truncate text-[12px] font-medium" title={a.name}>
                  {a.name}
                </div>
                <div className="mt-0.5 flex justify-between text-[11px] text-subtle">
                  <span>
                    {formatBytes(a.fileSize)}
                    {a.dimensions ? ` · ${a.dimensions.width}×${a.dimensions.height}` : ''}
                  </span>
                  <span>{timeAgo(a.createdAt)}</span>
                </div>
                {can('editor') ? (
                  <select className="mt-1.5 h-6 w-full rounded border border-border bg-panel-2 text-[11px] text-muted" value={a.websiteId || ''} onChange={(e) => moveAsset(a.id, e.target.value || null)} aria-label="Assigned website">
                    <option value="">Global</option>
                    {(sites || []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="mt-1 text-[11px] text-subtle">{siteName(a.websiteId)}</div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      </FileDropZone>
      {crop && <CropDialog asset={crop} onClose={() => setCrop(null)} />}
    </>
  )
}

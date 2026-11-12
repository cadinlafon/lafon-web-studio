import { Monitor, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '@/app/auth'
import { CreateWebsiteDialog, SitePreviewDialog, WebsiteCard } from '@/components/sites'
import { Button } from '@/components/ui/button'
import { EmptyState, PageHeader, Spinner } from '@/components/ui/card'
import { Input, NativeSelect } from '@/components/ui/input'
import { useWebsites } from '@/hooks/data'
import type { Website, WebsiteStatus } from '@/shared/types'

export function Websites() {
  const { can } = useAuth()
  const { sites } = useWebsites()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState<'active' | WebsiteStatus | 'all'>('active')
  const [creating, setCreating] = useState(false)
  const [preview, setPreview] = useState<Website | null>(null)
  const list = (sites || []).filter((s) => {
    if (status === 'active' && s.status === 'archived') return false
    if (status !== 'active' && status !== 'all' && s.status !== status) return false
    const term = q.trim().toLowerCase()
    return !term || s.name.toLowerCase().includes(term) || (s.primaryHostname || '').includes(term) || s.slug.includes(term)
  })
  return (
    <>
      <PageHeader
        title="My Websites"
        description="Create, organize and publish your websites."
        actions={
          can('admin') && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> Create website
            </Button>
          )
        }
      />
      <div className="mb-5 flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-subtle" />
          <Input className="pl-9" placeholder="Search by name or domain" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search websites" />
        </div>
        <NativeSelect className="w-44" value={status} onChange={(e) => setStatus(e.target.value as never)} aria-label="Filter by status">
          <option value="active">All active</option>
          <option value="draft">Draft</option>
          <option value="published">Published</option>
          <option value="publishing">Publishing</option>
          <option value="failed">Failed</option>
          <option value="archived">Archived</option>
          <option value="all">Everything</option>
        </NativeSelect>
      </div>
      {!sites ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : list.length === 0 ? (
        <EmptyState icon={<Monitor />} title={sites.length ? 'No websites match' : 'No websites yet'} description={sites.length ? 'Try a different search or filter.' : 'Create your first website to get started.'} />
      ) : (
        <div className="grid grid-cols-3 gap-4 max-lg:grid-cols-2 max-sm:grid-cols-1">
          {list.map((s) => (
            <WebsiteCard key={s.id} site={s} onPreview={setPreview} />
          ))}
        </div>
      )}
      <CreateWebsiteDialog open={creating} onOpenChange={setCreating} />
      <SitePreviewDialog site={preview} onClose={() => setPreview(null)} />
    </>
  )
}

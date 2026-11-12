import { Globe, Inbox, Monitor, Plus, Rocket } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/app/auth'
import { CreateWebsiteDialog, SitePreviewDialog, WebsiteCard } from '@/components/sites'
import { Button } from '@/components/ui/button'
import { Card, EmptyState, PageHeader, Spinner } from '@/components/ui/card'
import { useDomains, useWebsites } from '@/hooks/data'
import type { Website } from '@/shared/types'

export function Dashboard() {
  const { user, can } = useAuth()
  const { sites, error } = useWebsites()
  const domains = useDomains()
  const [creating, setCreating] = useState(false)
  const [preview, setPreview] = useState<Website | null>(null)
  const active = (sites || []).filter((s) => s.status !== 'archived')
  const stats = [
    { label: 'Websites', value: active.length, icon: Monitor },
    { label: 'Published', value: active.filter((s) => s.currentDeploymentId).length, icon: Rocket },
    { label: 'Connected domains', value: (domains || []).filter((d) => d.connectionStatus === 'connected').length, icon: Globe },
    { label: 'Need attention', value: active.filter((s) => s.status === 'failed').length + (domains || []).filter((d) => d.connectionStatus === 'error').length, icon: Inbox },
  ]
  return (
    <>
      <PageHeader
        title={`Welcome back${user?.displayName ? `, ${user.displayName.split(' ')[0]}` : ''}`}
        description="All of your websites in one place."
        actions={
          can('admin') && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> Create website
            </Button>
          )
        }
      />
      <div className="mb-8 grid grid-cols-4 gap-3 max-lg:grid-cols-2">
        {stats.map((s) => (
          <Card key={s.label} className="flex items-center gap-3 p-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-elevated text-muted">
              <s.icon className="h-4 w-4" />
            </div>
            <div>
              <div className="text-lg font-semibold leading-none">{sites ? s.value : '–'}</div>
              <div className="mt-1 text-xs text-muted">{s.label}</div>
            </div>
          </Card>
        ))}
      </div>
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-[15px] font-semibold">Recent websites</h2>
        <Link to="/websites" className="text-[13px] text-muted hover:text-foreground">
          View all →
        </Link>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      {!sites ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : active.length === 0 ? (
        <EmptyState
          icon={<Monitor />}
          title="No websites yet"
          description="Create your first website from a template or a blank page."
          action={
            can('admin') && (
              <Button onClick={() => setCreating(true)}>
                <Plus /> Create website
              </Button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-3 gap-4 max-lg:grid-cols-2 max-sm:grid-cols-1">
          {active.slice(0, 6).map((s) => (
            <WebsiteCard key={s.id} site={s} onPreview={setPreview} />
          ))}
        </div>
      )}
      <CreateWebsiteDialog open={creating} onOpenChange={setCreating} />
      <SitePreviewDialog site={preview} onClose={() => setPreview(null)} />
    </>
  )
}

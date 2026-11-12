import { ArrowLeft, ExternalLink, Eye, Pencil } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '@/app/auth'
import { SitePreviewDialog, siteUrl, StatusBadge } from '@/components/sites'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { sortPages, subscribePages, subscribeWebsite } from '@/services/websites'
import type { Page, Website } from '@/shared/types'
import { PagesTab } from './website/PagesTab'
import { SettingsTab } from './website/SettingsTab'
import { PublishingTab } from './website/PublishingTab'
import { FormsTab } from './website/FormsTab'
import { AnalyticsTab } from './website/AnalyticsTab'
import { IntegrationsTab } from './website/IntegrationsTab'

const TABS = [
  ['pages', 'Pages'],
  ['settings', 'Settings'],
  ['publishing', 'Publishing'],
  ['forms', 'Forms'],
  ['integrations', 'Integrations'],
  ['analytics', 'Analytics'],
] as const

export function WebsiteDetail() {
  const { websiteId, tab = 'pages' } = useParams()
  const { workspaceId, can } = useAuth()
  const nav = useNavigate()
  const [site, setSite] = useState<Website | null | undefined>(undefined)
  const [pages, setPages] = useState<Page[]>([])
  const [preview, setPreview] = useState(false)
  useEffect(() => (websiteId ? subscribeWebsite(websiteId, setSite) : undefined), [websiteId])
  useEffect(() => (websiteId && workspaceId ? subscribePages(workspaceId, websiteId, setPages) : undefined), [websiteId, workspaceId])
  if (site === undefined)
    return (
      <div className="flex justify-center py-20">
        <Spinner />
      </div>
    )
  if (!site || site.workspaceId !== workspaceId)
    return (
      <div className="py-20 text-center text-muted">
        Website not found. <Link to="/websites" className="text-primary">Back to websites</Link>
      </div>
    )
  const sorted = sortPages(pages, site.pageOrder)
  const url = siteUrl(site)
  return (
    <>
      <Link to="/websites" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-foreground">
        <ArrowLeft className="h-3.5 w-3.5" /> All websites
      </Link>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight">{site.name}</h1>
            <StatusBadge status={site.status} />
          </div>
          {url ? (
            <a href={url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[13px] text-muted hover:text-foreground">
              {url} <ExternalLink className="h-3 w-3" />
            </a>
          ) : (
            <p className="mt-1 text-[13px] text-subtle">Not published yet</p>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setPreview(true)}>
            <Eye /> Preview
          </Button>
          {can('editor') && site.homePageId && (
            <Button onClick={() => nav(`/editor/${site.id}/${site.homePageId}`)}>
              <Pencil /> Open editor
            </Button>
          )}
        </div>
      </div>
      <div className="mb-6 flex gap-1 border-b border-border">
        {TABS.map(([k, label]) => (
          <Link
            key={k}
            to={`/websites/${site.id}/${k}`}
            className={cn('-mb-px border-b-2 px-3 py-2 text-[13px] font-medium transition-colors', tab === k ? 'border-primary text-foreground' : 'border-transparent text-muted hover:text-foreground')}
          >
            {label}
          </Link>
        ))}
      </div>
      {tab === 'pages' && <PagesTab site={site} pages={sorted} />}
      {tab === 'settings' && <SettingsTab site={site} pages={sorted} />}
      {tab === 'publishing' && <PublishingTab site={site} />}
      {tab === 'forms' && <FormsTab site={site} />}
      {tab === 'integrations' && <IntegrationsTab site={site} />}
      {tab === 'analytics' && <AnalyticsTab site={site} pages={sorted} />}
      <SitePreviewDialog site={preview ? site : null} onClose={() => setPreview(false)} />
    </>
  )
}

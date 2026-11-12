import { CheckCircle2, Clock, Copy, Download, ExternalLink, Link2, Loader2, RotateCcw, Rocket, Trash2, XCircle } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/app/auth'
import { siteUrl } from '@/components/sites'
import { Button } from '@/components/ui/button'
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { confirm } from '@/components/ui/dialog'
import { NativeSelect } from '@/components/ui/input'
import { errorMessage, timeAgo } from '@/lib/utils'
import { createPreviewToken, exportWebsite, listPreviewTokens, publishWebsite, revokePreviewToken, rollbackWebsite, unpublishWebsite, type PreviewToken } from '@/services/publishing'
import { subscribeJobs } from '@/services/workspace'
import type { PublishingJob, Website } from '@/shared/types'

export function JobStatus({ job }: { job: PublishingJob }) {
  if (job.status === 'succeeded') return <Badge variant="success"><CheckCircle2 className="h-3 w-3" /> Succeeded</Badge>
  if (job.status === 'failed') return <Badge variant="danger"><XCircle className="h-3 w-3" /> Failed</Badge>
  return <Badge variant="info"><Loader2 className="h-3 w-3 animate-spin" /> {job.status}</Badge>
}

export function PublishingTab({ site }: { site: Website }) {
  const { workspaceId, can } = useAuth()
  const [jobs, setJobs] = useState<PublishingJob[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [tokens, setTokens] = useState<PreviewToken[] | null>(null)
  const [hours, setHours] = useState(72)
  useEffect(() => (workspaceId ? subscribeJobs(workspaceId, site.id, setJobs) : undefined), [workspaceId, site.id])
  const loadTokens = useCallback(() => {
    listPreviewTokens(site.id).then((r) => setTokens(r.tokens)).catch(() => setTokens([]))
  }, [site.id])
  useEffect(loadTokens, [loadTokens])
  const url = siteUrl(site)
  const run = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key)
    try {
      await fn()
      toast.success(ok)
    } catch (e) {
      toast.error(errorMessage(e), { duration: 10000 })
    } finally {
      setBusy(null)
    }
  }
  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader>
          <CardTitle>Publish</CardTitle>
          <CardDescription>Builds static HTML from the latest saved version of every page and deploys it. The current live version stays online until the new one succeeds.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          <Button disabled={!can('admin')} loading={busy === 'publish'} onClick={() => run('publish', () => publishWebsite(site.id), 'Website published')}>
            <Rocket /> {site.currentDeploymentId ? 'Republish' : 'Publish website'}
          </Button>
          {url && (
            <Button variant="outline" asChild>
              <a href={url} target="_blank" rel="noreferrer">
                <ExternalLink /> Open live site
              </a>
            </Button>
          )}
          <Button variant="outline" disabled={!site.currentDeploymentId || !can('editor')} loading={busy === 'export'} onClick={() => run('export', () => exportWebsite(site.id, `${site.slug}.zip`), 'Export downloaded')}>
            <Download /> Export ZIP
          </Button>
          {site.currentDeploymentId && (
            <Button
              variant="ghost"
              className="text-danger"
              disabled={!can('admin')}
              loading={busy === 'unpublish'}
              onClick={async () => {
                if (await confirm({ title: 'Take this website offline?', description: 'Visitors will see a “not found” page. Your deployments are kept so you can publish again.', danger: true, confirmLabel: 'Unpublish' }))
                  run('unpublish', () => unpublishWebsite(site.id), 'Website unpublished')
              }}
            >
              Unpublish
            </Button>
          )}
          {site.lastPublishError && site.status === 'failed' && <p className="w-full rounded-lg border border-danger/30 bg-danger/10 p-3 text-xs text-danger">Last publish failed: {site.lastPublishError}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Deployments</CardTitle>
          <CardDescription>Roll back instantly to any previous successful deployment.</CardDescription>
        </CardHeader>
        <CardContent>
          {jobs.length === 0 ? (
            <p className="text-sm text-muted">No deployments yet.</p>
          ) : (
            <div className="divide-y divide-border rounded-lg border border-border">
              {jobs.map((j) => {
                const current = j.deploymentId === site.currentDeploymentId && j.status === 'succeeded'
                return (
                  <div key={j.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                    <JobStatus job={j} />
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium">
                        Version {j.version} {j.isRollback && <span className="text-muted">(rollback)</span>} {current && <Badge variant="primary">Current</Badge>}
                      </div>
                      <div className="flex items-center gap-1 text-xs text-subtle">
                        <Clock className="h-3 w-3" /> {timeAgo(j.startedAt)}
                        {j.fileCount ? ` · ${j.fileCount} files` : ''}
                      </div>
                      {j.errorMessage && <div className="mt-1 text-xs text-danger">{j.errorMessage}</div>}
                    </div>
                    {j.status === 'succeeded' && !current && !j.isRollback && (
                      <Button size="sm" variant="outline" disabled={!can('admin')} loading={busy === j.id} onClick={() => run(j.id, () => rollbackWebsite(site.id, j.deploymentId), `Rolled back to version ${j.version}`)}>
                        <RotateCcw /> Roll back
                      </Button>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Preview links</CardTitle>
          <CardDescription>Share the current draft without publishing. Links expire automatically and can be revoked at any time. Pages are marked noindex.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex gap-2">
            <NativeSelect className="w-40" value={hours} onChange={(e) => setHours(Number(e.target.value))} aria-label="Link lifetime">
              <option value={1}>1 hour</option>
              <option value={24}>24 hours</option>
              <option value={72}>3 days</option>
              <option value={168}>7 days</option>
            </NativeSelect>
            <Button
              variant="outline"
              disabled={!can('editor')}
              loading={busy === 'token'}
              onClick={() =>
                run(
                  'token',
                  async () => {
                    const t = await createPreviewToken(site.id, hours)
                    await navigator.clipboard.writeText(t.url).catch(() => {})
                    loadTokens()
                  },
                  'Preview link created and copied',
                )
              }
            >
              <Link2 /> Create preview link
            </Button>
          </div>
          {tokens === null ? null : tokens.length === 0 ? (
            <p className="text-sm text-muted">No active preview links.</p>
          ) : (
            <div className="divide-y divide-border rounded-lg border border-border">
              {tokens.map((t) => (
                <div key={t.id} className="flex items-center gap-2 px-3 py-2">
                  <code className="min-w-0 flex-1 truncate text-xs text-muted">{t.url}</code>
                  <span className="text-xs text-subtle">expires {new Date(t.expiresAt).toLocaleString()}</span>
                  <Button size="icon-sm" variant="ghost" aria-label="Copy link" onClick={() => navigator.clipboard.writeText(t.url).then(() => toast.success('Copied'))}>
                    <Copy />
                  </Button>
                  <Button size="icon-sm" variant="ghost" aria-label="Revoke link" onClick={() => revokePreviewToken(site.id, t.id).then(loadTokens).catch((e) => toast.error(errorMessage(e)))}>
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

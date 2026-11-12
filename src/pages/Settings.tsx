import { updateProfile } from 'firebase/auth'
import { CheckCircle2, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/app/auth'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle, PageHeader } from '@/components/ui/card'
import { Field, Input } from '@/components/ui/input'
import { API_URL } from '@/lib/api'
import { USE_EMULATORS } from '@/lib/firebase'
import { errorMessage, timeAgo } from '@/lib/utils'
import { checkCloudflare, getHealth, type ApiHealth, type CloudflareCheck } from '@/services/publishing'
import { recentAudit, renameWorkspace } from '@/services/workspace'

export function Settings() {
  const { user, workspace, workspaceId, can } = useAuth()
  const [name, setName] = useState(user?.displayName || '')
  const [wsName, setWsName] = useState(workspace?.name || '')
  const [health, setHealth] = useState<ApiHealth | null | 'error'>(null)
  const [healthErr, setHealthErr] = useState('')
  const [audit, setAudit] = useState<Awaited<ReturnType<typeof recentAudit>>>([])
  const [cfCheck, setCfCheck] = useState<CloudflareCheck | null>(null)
  const [cfBusy, setCfBusy] = useState(false)
  useEffect(() => setWsName(workspace?.name || ''), [workspace?.name])
  useEffect(() => {
    getHealth().then(setHealth).catch((e) => (setHealth('error'), setHealthErr(errorMessage(e))))
  }, [])
  useEffect(() => {
    if (workspaceId && can('owner')) recentAudit(workspaceId).then(setAudit).catch(() => {})
  }, [workspaceId, can])
  return (
    <>
      <PageHeader title="Settings" description="Your account, workspace and infrastructure status." />
      <div className="flex flex-col gap-5">
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Name">
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Field label="Email" hint="Signed in with Google. Your email and photo come from your Google account.">
                <Input value={user?.email || ''} disabled />
              </Field>
            </div>
            <div className="flex gap-2">
              <Button onClick={() => updateProfile(user!, { displayName: name }).then(() => toast.success('Profile updated')).catch((e) => toast.error(errorMessage(e)))}>Save profile</Button>
            </div>
          </CardContent>
        </Card>
        {can('owner') && (
          <Card>
            <CardHeader>
              <CardTitle>Workspace</CardTitle>
            </CardHeader>
            <CardContent className="flex gap-2">
              <Input value={wsName} onChange={(e) => setWsName(e.target.value)} className="max-w-sm" />
              <Button variant="outline" onClick={() => renameWorkspace(workspaceId!, wsName.trim()).then(() => toast.success('Workspace renamed')).catch((e) => toast.error(errorMessage(e)))}>
                Rename
              </Button>
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle>Infrastructure</CardTitle>
            <CardDescription>
              Publishing API: <code className="text-foreground">{API_URL}</code>
              {USE_EMULATORS && ' · Firebase emulators'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {health === null ? (
              <p className="text-sm text-muted">Checking…</p>
            ) : health === 'error' ? (
              <p className="flex items-center gap-1.5 text-sm text-danger">
                <XCircle className="h-4 w-4" /> {healthErr}
              </p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {Object.entries(health.features).map(([k, v]) => (
                  <div key={k} className="flex items-center gap-2 text-[13px]">
                    {v ? <CheckCircle2 className="h-4 w-4 text-success" /> : <XCircle className="h-4 w-4 text-subtle" />}
                    <span className={v ? '' : 'text-muted'}>{k}</span>
                  </div>
                ))}
                <div className="text-xs text-subtle sm:col-span-2">
                  Worker v{health.version} · sites at {health.sitesBaseUrl}
                </div>
                {can('owner') && (
                  <div className="sm:col-span-2">
                    <Button
                      size="sm"
                      variant="outline"
                      loading={cfBusy}
                      onClick={() => {
                        setCfBusy(true)
                        checkCloudflare()
                          .then(setCfCheck)
                          .catch((e) => toast.error(errorMessage(e)))
                          .finally(() => setCfBusy(false))
                      }}
                    >
                      Test Cloudflare connection
                    </Button>
                    {cfCheck && (
                      <div className="mt-3 flex flex-col gap-1.5 text-[13px]">
                        {!cfCheck.configured && <p className="text-muted">No Cloudflare API token is set on the Worker yet.</p>}
                        {cfCheck.results.map((r) => (
                          <div key={r.check} className="flex items-start gap-2">
                            {r.ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-success" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" />}
                            <span>
                              {r.check} <span className="text-muted">— {r.detail}</span>
                            </span>
                          </div>
                        ))}
                        {cfCheck.note && <p className="text-xs text-subtle">{cfCheck.note}</p>}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
        {can('owner') && (
          <Card>
            <CardHeader>
              <CardTitle>Audit log</CardTitle>
              <CardDescription>Recent administrative actions performed through the API.</CardDescription>
            </CardHeader>
            <CardContent>
              {audit.length === 0 ? (
                <p className="text-sm text-muted">No entries yet.</p>
              ) : (
                <div className="divide-y divide-border text-[13px]">
                  {audit.map((a) => (
                    <div key={a.id} className="flex justify-between gap-3 py-2">
                      <span>
                        <span className="font-mono text-xs">{a.action}</span> {a.target && <span className="text-muted">· {a.target}</span>}
                      </span>
                      <span className="text-xs text-subtle">
                        {a.actorEmail} · {timeAgo(a.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </>
  )
}

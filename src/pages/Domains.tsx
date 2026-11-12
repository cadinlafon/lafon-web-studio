import { AlertTriangle, CheckCircle2, Circle, Copy, ExternalLink, Globe, Loader2, Plus, RefreshCw, Star, Trash2, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/app/auth'
import { Button } from '@/components/ui/button'
import { Badge, Card, EmptyState, PageHeader, Spinner } from '@/components/ui/card'
import { confirm, Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Field, Input, NativeSelect } from '@/components/ui/input'
import { useDomains, useWebsites } from '@/hooks/data'
import { api } from '@/lib/api'
import { cn, errorMessage, timeAgo } from '@/lib/utils'
import type { Domain } from '@/shared/types'

type DnsRecord = { type: string; name: string; content: string; priority?: number }
type Inspection = {
  hostname: string
  apex: string
  isApex: boolean
  alreadyRegistered: { websiteName?: string; sameWorkspace: boolean } | null
  live: { ns: string[]; a: string[]; aaaa: string[]; cname: string[]; mx: string[]; txt: string[]; dmarc: string[] }
  nameserversAreCloudflare: boolean
  registrarGuess: string
  dnsHostGuess: string
  zone: { id: string; status: string; nameServers: string[] } | null
  saasAvailable: boolean
  saasTarget: string | null
  recommended: 'cloudflare-zone' | 'saas-cname'
  emailWarnings: string[]
  cloudflareConfigured: boolean
}
type DomainDetail = {
  domain: Domain
  instructions: { method: Domain['method']; nameservers?: string[]; records?: DnsRecord[]; importedRecords?: DnsRecord[]; missingRecords?: DnsRecord[]; notes: string[] }
}

const HOSTNAME_RE = /^(?=.{4,253}$)(?!-)([a-z0-9-]{1,63}(?<!-)\.)+[a-z]{2,63}$/

export function normalizeHostname(input: string): string {
  return input.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.$/, '')
}

function StatusDot({ ok, pending, label }: { ok: boolean; pending?: boolean; label: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1 text-[12px]', ok ? 'text-success' : pending ? 'text-warning' : 'text-danger')}>
      {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : pending ? <Circle className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
      {label}
    </span>
  )
}

function connectionBadge(d: Domain) {
  if (d.connectionStatus === 'connected') return <Badge variant="success">Connected</Badge>
  if (d.connectionStatus === 'error') return <Badge variant="danger">Error</Badge>
  if (d.verificationStatus === 'awaiting-nameservers') return <Badge variant="warning">Awaiting nameservers</Badge>
  return <Badge variant="warning">Pending</Badge>
}

function Copyable({ value }: { value: string }) {
  return (
    <button type="button" onClick={() => navigator.clipboard.writeText(value).then(() => toast.success('Copied'))} className="group inline-flex max-w-full items-center gap-1.5 rounded bg-panel-2 px-1.5 py-0.5 font-mono text-[12px] hover:bg-elevated cursor-pointer">
      <span className="truncate">{value}</span>
      <Copy className="h-3 w-3 shrink-0 text-subtle group-hover:text-foreground" />
    </button>
  )
}

function RecordTable({ records }: { records: DnsRecord[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left text-[12px]">
        <thead className="bg-panel-2 text-subtle">
          <tr>
            <th className="px-3 py-2 font-medium">Type</th>
            <th className="px-3 py-2 font-medium">Host / Name</th>
            <th className="px-3 py-2 font-medium">Value / Points to</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {records.map((r, i) => (
            <tr key={i}>
              <td className="px-3 py-2 font-mono">{r.type}</td>
              <td className="px-3 py-2"><Copyable value={r.name} /></td>
              <td className="px-3 py-2"><Copyable value={r.priority ? `${r.priority} ${r.content}` : r.content} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function BluehostNameserverSteps({ nameservers }: { nameservers: string[] }) {
  return (
    <ol className="list-decimal space-y-1.5 pl-5 text-[13px] text-muted">
      <li>Sign in to your Bluehost account and open <b className="text-foreground">Domains</b> (in the left menu, or Account → Domains in the classic view).</li>
      <li>Select the domain, then open the <b className="text-foreground">DNS</b> / <b className="text-foreground">Nameservers</b> tab.</li>
      <li>Choose <b className="text-foreground">Custom nameservers</b> (sometimes “Use custom nameservers”), remove the Bluehost entries (ns1/ns2.bluehost.com), and enter exactly:</li>
      <li className="list-none">
        <div className="my-1 flex flex-col gap-1">
          {nameservers.map((n) => (
            <Copyable key={n} value={n} />
          ))}
        </div>
      </li>
      <li>Save. Bluehost may ask you to confirm; the domain stays registered at Bluehost — only DNS moves to Cloudflare.</li>
      <li>Propagation usually takes 15 minutes to a few hours (up to 24–48h). Come back and click <b className="text-foreground">Check now</b>.</li>
    </ol>
  )
}

export function Domains() {
  const { can } = useAuth()
  const domains = useDomains()
  const { sites } = useWebsites()
  const [adding, setAdding] = useState(false)
  const [open, setOpen] = useState<Domain | null>(null)
  return (
    <>
      <PageHeader
        title="Domains"
        description="Connect domains you own (e.g. from Bluehost) to your websites. Your registrar stays the same; Cloudflare handles DNS, hosting and HTTPS."
        actions={
          can('owner') && (
            <Button onClick={() => setAdding(true)}>
              <Plus /> Add domain
            </Button>
          )
        }
      />
      {!domains ? (
        <div className="flex justify-center py-16"><Spinner /></div>
      ) : domains.length === 0 ? (
        <EmptyState icon={<Globe />} title="No domains connected" description="Add a domain to publish a website at your own address, like lafarm.com." action={can('owner') && <Button onClick={() => setAdding(true)}><Plus /> Add domain</Button>} />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-[13px]">
            <thead className="border-b border-border text-[11px] uppercase tracking-wide text-subtle">
              <tr>
                <th className="px-4 py-2.5 font-medium">Domain</th>
                <th className="px-4 py-2.5 font-medium">Website</th>
                <th className="px-4 py-2.5 font-medium">Registrar / DNS</th>
                <th className="px-4 py-2.5 font-medium">Verification</th>
                <th className="px-4 py-2.5 font-medium">SSL</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Checked</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {domains.map((d) => (
                <tr key={d.id} className="cursor-pointer hover:bg-panel-2" onClick={() => setOpen(d)}>
                  <td className="px-4 py-3 font-medium">
                    <span className="flex items-center gap-1.5">
                      {d.hostname}
                      {d.isPrimary && <Star className="h-3.5 w-3.5 fill-warning text-warning" aria-label="Primary domain" />}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted">{sites?.find((s) => s.id === d.websiteId)?.name || <span className="text-subtle">Unassigned</span>}</td>
                  <td className="px-4 py-3 text-muted">
                    {d.registrar} / {d.dnsProvider === 'cloudflare' ? 'Cloudflare' : d.dnsProvider === 'external' ? 'External' : '—'}
                  </td>
                  <td className="px-4 py-3"><StatusDot ok={d.verificationStatus === 'verified'} pending={d.verificationStatus !== 'failed'} label={d.verificationStatus} /></td>
                  <td className="px-4 py-3"><StatusDot ok={d.sslStatus === 'active'} pending={d.sslStatus === 'pending' || d.sslStatus === 'unknown'} label={d.sslStatus} /></td>
                  <td className="px-4 py-3">{connectionBadge(d)}</td>
                  <td className="px-4 py-3 text-subtle">{timeAgo(d.lastCheckedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
      {adding && <AddDomainDialog onClose={() => setAdding(false)} onCreated={(d) => (setAdding(false), setOpen(d))} />}
      {open && <DomainDialog domain={domains?.find((d) => d.id === open.id) || open} onClose={() => setOpen(null)} />}
    </>
  )
}

function AddDomainDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (d: Domain) => void }) {
  const { sites } = useWebsites()
  const { workspaceId } = useAuth()
  const [host, setHost] = useState('')
  const [websiteId, setWebsiteId] = useState('')
  const [busy, setBusy] = useState(false)
  const [info, setInfo] = useState<Inspection | null>(null)
  const [method, setMethod] = useState<Domain['method']>('cloudflare-zone')
  const hostname = normalizeHostname(host)
  const valid = HOSTNAME_RE.test(hostname)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Add a domain" description="We’ll inspect its current DNS before changing anything." wide>
        {!info ? (
          <form
            className="flex flex-col gap-4"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!valid) return
              setBusy(true)
              try {
                const r = await api<Inspection>('/api/domains/inspect', { body: { hostname } })
                setInfo(r)
                setMethod(r.recommended)
              } catch (er) {
                toast.error(errorMessage(er))
              } finally {
                setBusy(false)
              }
            }}
          >
            <Field label="Domain name" error={host && !valid ? 'Enter a domain like example.com or www.example.com (no https://)' : undefined} hint="Use the bare domain (example.com) or a subdomain (www.example.com, shop.example.com).">
              <Input autoFocus value={host} onChange={(e) => setHost(e.target.value)} placeholder="lafarm.com" className="font-mono" />
            </Field>
            <Field label="Connect to website">
              <NativeSelect value={websiteId} onChange={(e) => setWebsiteId(e.target.value)}>
                <option value="">Choose later</option>
                {(sites || []).filter((s) => s.status !== 'archived').map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </NativeSelect>
            </Field>
            <DialogFooter>
              <Button type="submit" loading={busy} disabled={!valid}>Check domain</Button>
            </DialogFooter>
          </form>
        ) : (
          <div className="flex flex-col gap-4 text-[13px]">
            {!info.cloudflareConfigured && (
              <div className="flex gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                The Worker has no Cloudflare API token configured, so domains can be registered here but not connected yet. See README → “Configure Cloudflare”.
              </div>
            )}
            {info.alreadyRegistered && (
              <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-danger">
                {info.hostname} is already registered in LaFon Page Studio{info.alreadyRegistered.sameWorkspace ? ` (${info.alreadyRegistered.websiteName || 'this workspace'}). Open it from the Domains list instead.` : ' by another workspace.'}
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-border p-3">
                <div className="mb-1 text-[11px] uppercase tracking-wide text-subtle">Current DNS</div>
                <div>Registrar (guess): <b>{info.registrarGuess}</b></div>
                <div>DNS host: <b>{info.dnsHostGuess}</b></div>
                <div className="mt-1 font-mono text-[11px] text-muted">{info.live.ns.join(', ') || 'No nameservers found — is the domain registered?'}</div>
              </div>
              <div className="rounded-lg border border-border p-3">
                <div className="mb-1 text-[11px] uppercase tracking-wide text-subtle">Currently points to</div>
                <div className="font-mono text-[11px] text-muted">
                  {[...info.live.cname.map((c) => `CNAME ${c}`), ...info.live.a.map((a) => `A ${a}`), ...info.live.aaaa.map((a) => `AAAA ${a}`)].join('\n') || 'Nothing (no A/AAAA/CNAME)'}
                </div>
              </div>
            </div>
            {info.emailWarnings.length > 0 && (
              <div className="rounded-lg border border-info/30 bg-info/10 p-3 text-info">
                <div className="mb-1 font-medium">Email records detected — these must be preserved</div>
                <ul className="list-disc pl-5 text-[12px]">
                  {info.emailWarnings.map((w) => <li key={w}>{w}</li>)}
                </ul>
              </div>
            )}
            <div className="flex flex-col gap-2">
              <div className="text-[12px] font-semibold">Connection method</div>
              <label className={cn('flex cursor-pointer gap-3 rounded-lg border p-3', method === 'cloudflare-zone' ? 'border-primary bg-primary/5' : 'border-border')}>
                <input type="radio" checked={method === 'cloudflare-zone'} onChange={() => setMethod('cloudflare-zone')} className="mt-1" />
                <div>
                  <div className="font-medium">Cloudflare-managed DNS <Badge variant="primary">Recommended</Badge></div>
                  <p className="text-[12px] text-muted">Keep the domain registered at Bluehost; change its nameservers to Cloudflare. Works for root domains (example.com) and subdomains, free SSL, no per-domain fees. Existing records (including email) are imported into Cloudflare first.</p>
                </div>
              </label>
              <label className={cn('flex gap-3 rounded-lg border p-3', !info.saasAvailable || info.isApex ? 'cursor-not-allowed opacity-50' : 'cursor-pointer', method === 'saas-cname' ? 'border-primary bg-primary/5' : 'border-border')}>
                <input type="radio" disabled={!info.saasAvailable || info.isApex} checked={method === 'saas-cname'} onChange={() => setMethod('saas-cname')} className="mt-1" />
                <div>
                  <div className="font-medium">Keep DNS at Bluehost (CNAME)</div>
                  <p className="text-[12px] text-muted">
                    Add a CNAME and a verification TXT record in Bluehost’s DNS. Only for subdomains like www.example.com — root domains can’t use a CNAME at Bluehost.
                    {!info.saasAvailable && ' Requires Cloudflare for SaaS to be set up on a zone you own (see README); not configured.'}
                  </p>
                </div>
              </label>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setInfo(null)}>Back</Button>
              <Button
                loading={busy}
                disabled={!!info.alreadyRegistered}
                onClick={async () => {
                  setBusy(true)
                  try {
                    const r = await api<{ domain: Domain }>('/api/domains', { body: { hostname: info.hostname, websiteId: websiteId || null, method, workspaceId } })
                    toast.success('Domain added — follow the DNS steps to connect it')
                    onCreated(r.domain)
                  } catch (er) {
                    toast.error(errorMessage(er))
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                Continue
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function DomainDialog({ domain, onClose }: { domain: Domain; onClose: () => void }) {
  const { can } = useAuth()
  const { sites } = useWebsites()
  const [detail, setDetail] = useState<DomainDetail | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [conflict, setConflict] = useState<string | null>(null)
  const load = () => api<DomainDetail>(`/api/domains/${encodeURIComponent(domain.id)}`).then(setDetail).catch((e) => toast.error(errorMessage(e)))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => void load(), [domain.id])
  const run = async (key: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(key)
    setConflict(null)
    try {
      await fn()
      if (ok) toast.success(ok)
      await load()
    } catch (e) {
      const err = e as { code?: string }
      if (err.code === 'dns_conflict') setConflict(errorMessage(e))
      else toast.error(errorMessage(e), { duration: 10000 })
    } finally {
      setBusy(null)
    }
  }
  const ins = detail?.instructions
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={domain.hostname} description={`${domain.method === 'cloudflare-zone' ? 'Cloudflare-managed DNS' : 'CNAME at external DNS'} · added ${timeAgo(domain.createdAt)}`} wide>
        <div className="flex flex-col gap-5 text-[13px]">
          <div className="flex flex-wrap items-center gap-4">
            {connectionBadge(domain)}
            <StatusDot ok={domain.verificationStatus === 'verified'} pending={domain.verificationStatus !== 'failed'} label={`Ownership: ${domain.verificationStatus}`} />
            <StatusDot ok={domain.sslStatus === 'active'} pending={domain.sslStatus !== 'failed'} label={`HTTPS: ${domain.sslStatus}`} />
            {domain.connectionStatus === 'connected' && (
              <a href={`https://${domain.hostname}/`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                Visit <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          {domain.lastError && <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-[12px] text-danger">{domain.lastError}</div>}
          {conflict && (
            <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-[12px] text-warning">
              {conflict}
              <div className="mt-2">
                <Button size="sm" variant="danger" loading={busy === 'override'} onClick={() => run('override', () => api(`/api/domains/${encodeURIComponent(domain.id)}/verify`, { body: { overrideExistingRecord: true } }), 'Domain connected')}>
                  Replace that record and connect
                </Button>
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Website">
              <NativeSelect
                disabled={!can('owner')}
                value={domain.websiteId || ''}
                onChange={(e) => run('assign', () => api(`/api/domains/${encodeURIComponent(domain.id)}`, { method: 'PATCH', body: { websiteId: e.target.value || null } }), 'Domain reassigned')}
              >
                <option value="">Unassigned</option>
                {(sites || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </NativeSelect>
            </Field>
            <Field label="Primary domain" hint="The primary domain is used for canonical URLs and the sitemap.">
              <Button variant="outline" disabled={!can('owner') || domain.isPrimary || !domain.websiteId} loading={busy === 'primary'} onClick={() => run('primary', () => api(`/api/domains/${encodeURIComponent(domain.id)}`, { method: 'PATCH', body: { isPrimary: true } }), 'Primary domain set')}>
                <Star /> {domain.isPrimary ? 'This is the primary domain' : 'Make primary'}
              </Button>
            </Field>
          </div>

          {!detail ? (
            <div className="flex justify-center py-6"><Spinner /></div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="text-[13px] font-semibold">DNS instructions</div>
              {ins?.method === 'cloudflare-zone' && !domain.cloudflareZoneId && (
                <div className="rounded-lg border border-border p-3">
                  <p className="mb-2 text-muted">Step 1 — add <b className="text-foreground">{domain.apexDomain}</b> to your Cloudflare account. Cloudflare scans and imports your existing DNS records (website, email MX, SPF, DKIM, DMARC) so nothing is lost. Nothing changes for visitors until you update nameservers at Bluehost.</p>
                  <Button disabled={!can('owner')} loading={busy === 'zone'} onClick={() => run('zone', () => api(`/api/domains/${encodeURIComponent(domain.id)}/zone`, { method: 'POST', body: {} }), 'Cloudflare zone created')}>
                    Add {domain.apexDomain} to Cloudflare
                  </Button>
                </div>
              )}
              {ins?.method === 'cloudflare-zone' && ins.nameservers && ins.nameservers.length > 0 && (
                <>
                  {ins.missingRecords && ins.missingRecords.length > 0 && (
                    <div className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-[12px] text-warning">
                      <div className="mb-2 flex items-center gap-1.5 font-medium"><AlertTriangle className="h-4 w-4" /> These live records were not found in Cloudflare yet. Add them in the Cloudflare dashboard (DNS → Records) before changing nameservers, or email/other services may stop working:</div>
                      <RecordTable records={ins.missingRecords} />
                    </div>
                  )}
                  <div className="rounded-lg border border-border p-3">
                    <div className="mb-2 font-medium">Step 2 — point Bluehost to Cloudflare’s nameservers</div>
                    <BluehostNameserverSteps nameservers={ins.nameservers} />
                  </div>
                </>
              )}
              {ins?.method === 'saas-cname' && ins.records && (
                <div className="rounded-lg border border-border p-3">
                  <div className="mb-2 font-medium">Add these records in Bluehost (Domains → your domain → DNS → Add record)</div>
                  <RecordTable records={ins.records} />
                  <p className="mt-2 text-[12px] text-muted">If a record with the same host already exists (e.g. an existing “www” CNAME or A record), edit it instead of adding a duplicate. Don’t touch MX/TXT records used for email.</p>
                </div>
              )}
              {ins?.notes.map((n) => <p key={n} className="text-[12px] text-muted">{n}</p>)}
            </div>
          )}
          <DialogFooter>
            <Button
              variant="ghost"
              className="mr-auto text-danger"
              disabled={!can('owner')}
              loading={busy === 'remove'}
              onClick={async () => {
                if (await confirm({ title: `Remove ${domain.hostname}?`, description: 'The domain is disconnected from its website. DNS records in Cloudflare (including email) are left untouched.', danger: true, confirmLabel: 'Remove domain' }))
                  run('remove', () => api(`/api/domains/${encodeURIComponent(domain.id)}`, { method: 'DELETE' }), 'Domain removed').then(onClose)
              }}
            >
              <Trash2 /> Remove
            </Button>
            <Button variant="outline" loading={busy === 'verify'} disabled={!can('owner')} onClick={() => run('verify', () => api(`/api/domains/${encodeURIComponent(domain.id)}/verify`, { body: {} }))}>
              {busy === 'verify' ? <Loader2 className="animate-spin" /> : <RefreshCw />} Check now
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}

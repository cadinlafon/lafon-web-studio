import { AlertTriangle, ArrowRight, CheckCircle2, ChevronDown, Circle, Copy, ExternalLink, Globe, Loader2, Plus, RefreshCw, Star, Trash2, XCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/app/auth'
import { Button } from '@/components/ui/button'
import { Badge, Card, EmptyState, PageHeader, Spinner } from '@/components/ui/card'
import { confirm, Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { Field, Input, NativeSelect } from '@/components/ui/input'
import { useDomains, useWebsites } from '@/hooks/data'
import { api } from '@/lib/api'
import { cn, errorMessage, timeAgo } from '@/lib/utils'
import { DNS_PROVIDERS, GENERIC_PROVIDER, providerById } from '@/shared/dnsProviders'
import type { Domain } from '@/shared/types'

type DnsRecord = { type: string; name: string; fullName?: string; content: string; priority?: number }
type Check = { dns: 'ok' | 'wrong' | 'missing'; seen: string[]; verified: boolean; https: boolean; live: boolean; problem: string | null; apexForward: 'ok' | 'missing' | 'unknown' | null; apexLocation: string | null }
type Inspection = {
  hostname: string
  apex: string
  isApex: boolean
  alreadyRegistered: { websiteName?: string; sameWorkspace: boolean } | null
  live: { ns: string[]; a: string[]; aaaa: string[]; cname: string[]; mx: string[]; txt: string[]; dmarc: string[] }
  nameserversAreCloudflare: boolean
  registrarGuess: string
  dnsHostGuess: string
  dnsProviderId: string
  connectHostname: string
  zone: { id: string; status: string; nameServers: string[] } | null
  saasAvailable: boolean
  saasTarget: string | null
  recommended: 'cloudflare-zone' | 'saas-cname'
  emailWarnings: string[]
  cloudflareConfigured: boolean
}
type DomainDetail = {
  domain: Domain
  instructions: { method: Domain['method']; nameservers?: string[]; records?: DnsRecord[]; backupRecords?: DnsRecord[]; importedRecords?: DnsRecord[]; missingRecords?: DnsRecord[]; dnsProviderId?: string; check?: Check; notes: string[] }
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
  if (d.method === 'saas-cname') return <Badge variant="warning">{d.dnsStatus === 'ok' ? 'Verifying' : 'Waiting for DNS record'}</Badge>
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

function NameserverSteps({ nameservers, provider }: { nameservers: string[]; provider: string }) {
  return (
    <ol className="list-decimal space-y-1.5 pl-5 text-[13px] text-muted">
      <li>Sign in to <b className="text-foreground">{provider}</b> and open your domain’s settings.</li>
      <li>Find <b className="text-foreground">Nameservers</b> (sometimes under DNS or Advanced).</li>
      <li>Choose <b className="text-foreground">Custom nameservers</b>, remove the current ones, and enter exactly:</li>
      <li className="list-none">
        <div className="my-1 flex flex-col gap-1">
          {nameservers.map((n) => (
            <Copyable key={n} value={n} />
          ))}
        </div>
      </li>
      <li>Save. The domain stays registered where it is — only DNS moves to Cloudflare.</li>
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
        description="Connect a domain you own (from GoDaddy, Namecheap, Squarespace or anywhere else). Add one DNS record where you bought it, then press Check — HTTPS is set up for you."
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
                <th className="px-4 py-2.5 font-medium">Provider</th>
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
                    {d.method === 'saas-cname' ? d.dnsHostName || d.registrar : `${d.registrar} / ${d.dnsProvider === 'cloudflare' ? 'Cloudflare' : d.dnsProvider === 'external' ? 'External' : '—'}`}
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
  const [method, setMethod] = useState<Domain['method']>('saas-cname')
  const [advanced, setAdvanced] = useState(false)
  const hostname = normalizeHostname(host)
  const valid = HOSTNAME_RE.test(hostname)
  const simple = method === 'saas-cname'
  const forwards = !!info && simple && info.connectHostname === `www.${info.apex}`
  const connectHost = info ? (simple ? info.connectHostname : info.hostname) : ''
  const provider = info ? providerById(info.dnsProviderId) : GENERIC_PROVIDER
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title="Connect a domain" description={info ? `Connecting ${connectHost}` : 'Use a domain you already own. Nothing changes until you add the DNS record.'} wide>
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
                setAdvanced(false)
              } catch (er) {
                toast.error(errorMessage(er))
              } finally {
                setBusy(false)
              }
            }}
          >
            <Field label="Your domain" error={host && !valid ? 'Enter a domain like mybakery.com (no https://)' : undefined} hint="The address you bought, like mybakery.com. You can also use a subdomain like shop.mybakery.com.">
              <Input autoFocus value={host} onChange={(e) => setHost(e.target.value)} placeholder="mybakery.com" className="font-mono" />
            </Field>
            <Field label="Show this website">
              <NativeSelect value={websiteId} onChange={(e) => setWebsiteId(e.target.value)}>
                <option value="">Choose later</option>
                {(sites || []).filter((s) => s.status !== 'archived').map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </NativeSelect>
            </Field>
            <DialogFooter>
              <Button type="submit" loading={busy} disabled={!valid}>Continue <ArrowRight /></Button>
            </DialogFooter>
          </form>
        ) : (
          <div className="flex flex-col gap-4 text-[13px]">
            {!info.cloudflareConfigured && (
              <div className="flex gap-2 rounded-lg border border-warning/30 bg-warning/10 p-3 text-warning">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                Domain connecting isn’t set up on this Page Studio yet (no Cloudflare API token on the Worker). You can add the domain now and connect it later.
              </div>
            )}
            {info.alreadyRegistered && (
              <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-danger">
                {info.hostname} is already added{info.alreadyRegistered.sameWorkspace ? ` (${info.alreadyRegistered.websiteName || 'in this workspace'}). Open it from the Domains list instead.` : ' by another account.'}
              </div>
            )}
            <div className="flex items-center gap-3 rounded-lg border border-border p-3">
              <Globe className="h-5 w-5 shrink-0 text-subtle" />
              <div className="min-w-0">
                <div className="font-medium">{info.apex}</div>
                <div className="text-[12px] text-muted">
                  {info.live.ns.length ? <>DNS is managed at <b className="text-foreground">{provider.id === 'generic' ? info.dnsHostGuess : provider.name}</b>{info.registrarGuess && !/unknown|not found/i.test(info.registrarGuess) && info.registrarGuess !== provider.name ? <> · registered with {info.registrarGuess}</> : null}</> : 'We couldn’t find this domain online. Check the spelling, or that it’s registered.'}
                </div>
              </div>
            </div>

            {simple ? (
              <div className="flex flex-col gap-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
                <div className="font-medium">Here’s what happens next</div>
                <ol className="list-decimal space-y-1 pl-5 text-[12px] text-muted">
                  <li>We give you <b className="text-foreground">one DNS record</b> to add at {provider.id === 'generic' ? 'your domain provider' : provider.name}, with step-by-step instructions.</li>
                  {forwards && (
                    <li>
                      Your site will live at <b className="text-foreground">{info.connectHostname}</b>. You’ll also turn on <b className="text-foreground">forwarding</b> so people who type {info.hostname} land there too{info.isApex ? '' : ' (recommended)'} (root domains can’t use the record we need — this is how most website builders handle it).
                    </li>
                  )}
                  <li>Press <b className="text-foreground">Check connection</b>. We keep checking for you — HTTPS is set up automatically.</li>
                </ol>
                <p className="text-[12px] text-muted">Your email and anything else on the domain keep working. You don’t move or transfer anything.</p>
              </div>
            ) : (
              <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
                <div className="font-medium">Nameserver method</div>
                <p className="text-[12px] text-muted">Move the domain’s DNS to Cloudflare by changing its nameservers. Works for {info.hostname} without www, but all DNS records (including email) then live in Cloudflare — we import them first.</p>
                {info.emailWarnings.length > 0 && (
                  <div className="rounded-lg border border-info/30 bg-info/10 p-2.5 text-[12px] text-info">
                    <div className="mb-1 font-medium">Email records found — they’ll be copied over</div>
                    <ul className="list-disc pl-5">{info.emailWarnings.map((w) => <li key={w}>{w}</li>)}</ul>
                  </div>
                )}
              </div>
            )}

            <button type="button" onClick={() => setAdvanced((a) => !a)} className="inline-flex w-fit cursor-pointer items-center gap-1 text-[12px] text-subtle hover:text-foreground">
              <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', advanced && 'rotate-180')} /> Advanced: connection method
            </button>
            {advanced && (
              <div className="flex flex-col gap-2">
                <label className={cn('flex gap-3 rounded-lg border p-3', !info.saasAvailable ? 'cursor-not-allowed opacity-50' : 'cursor-pointer', simple ? 'border-primary bg-primary/5' : 'border-border')}>
                  <input type="radio" disabled={!info.saasAvailable} checked={simple} onChange={() => setMethod('saas-cname')} className="mt-1" />
                  <div>
                    <div className="font-medium">Add a DNS record <Badge variant="primary">Recommended</Badge></div>
                    <p className="text-[12px] text-muted">Keep DNS where it is and add one CNAME record. {info.isApex ? `Connects ${info.connectHostname}; ${info.hostname} forwards to it.` : ''}{!info.saasAvailable && ' Not set up on this Page Studio yet (Cloudflare for SaaS).'}</p>
                  </div>
                </label>
                <label className={cn('flex cursor-pointer gap-3 rounded-lg border p-3', !simple ? 'border-primary bg-primary/5' : 'border-border')}>
                  <input type="radio" checked={!simple} onChange={() => setMethod('cloudflare-zone')} className="mt-1" />
                  <div>
                    <div className="font-medium">Change nameservers</div>
                    <p className="text-[12px] text-muted">Move DNS to Cloudflare. Use this if you want {info.isApex ? info.hostname : info.apex} itself (no www) as the address, or your provider has no forwarding.</p>
                  </div>
                </label>
              </div>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setInfo(null)}>Back</Button>
              <Button
                loading={busy}
                disabled={!!info.alreadyRegistered}
                onClick={async () => {
                  setBusy(true)
                  try {
                    const r = await api<{ domain: Domain }>('/api/domains', { body: { hostname: connectHost, websiteId: websiteId || null, method, workspaceId, forwardApex: forwards } })
                    toast.success(simple ? 'Now add the DNS record' : 'Domain added — follow the steps to connect it')
                    onCreated(r.domain)
                  } catch (er) {
                    toast.error(errorMessage(er))
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                {simple ? 'Show me the DNS record' : 'Continue'} <ArrowRight />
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
  const waiting = domain.method === 'saas-cname' && domain.connectionStatus !== 'connected' && can('owner')
  const busyRef = useRef(busy)
  busyRef.current = busy
  useEffect(() => {
    if (!waiting) return
    const started = Date.now()
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      if (!busyRef.current && document.visibilityState === 'visible') {
        await api(`/api/domains/${encodeURIComponent(domain.id)}/verify`, { body: {} }).catch(() => {})
        await load()
      }
      timer = setTimeout(tick, Date.now() - started < 5 * 60_000 ? 20_000 : 60_000)
    }
    timer = setTimeout(tick, 4000)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, domain.id])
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
      <DialogContent title={domain.hostname} description={`${domain.method === 'cloudflare-zone' ? 'Nameserver method' : 'DNS record method'} · added ${timeAgo(domain.createdAt)}`} wide>
        <div className="flex flex-col gap-5 text-[13px]">
          <div className="flex flex-wrap items-center gap-4">
            {connectionBadge(domain)}
            {domain.method !== 'saas-cname' && (
              <>
                <StatusDot ok={domain.verificationStatus === 'verified'} pending={domain.verificationStatus !== 'failed'} label={`Ownership: ${domain.verificationStatus}`} />
                <StatusDot ok={domain.sslStatus === 'active'} pending={domain.sslStatus !== 'failed'} label={`HTTPS: ${domain.sslStatus}`} />
              </>
            )}
            {domain.connectionStatus === 'connected' && (
              <a href={`https://${domain.hostname}/`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                Visit <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          {domain.lastError && domain.method !== 'saas-cname' && <div className="rounded-lg border border-danger/30 bg-danger/10 p-3 text-[12px] text-danger">{domain.lastError}</div>}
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
              {ins?.method !== 'saas-cname' && <div className="text-[13px] font-semibold">DNS instructions</div>}
              {ins?.method === 'cloudflare-zone' && !domain.cloudflareZoneId && (
                <div className="rounded-lg border border-border p-3">
                  <p className="mb-2 text-muted">Step 1 — add <b className="text-foreground">{domain.apexDomain}</b> to your Cloudflare account. Cloudflare scans and imports your existing DNS records (website, email MX, SPF, DKIM, DMARC) so nothing is lost. Nothing changes for visitors until you update the nameservers.</p>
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
                    <div className="mb-2 font-medium">Step 2 — point your domain to Cloudflare’s nameservers</div>
                    <NameserverSteps nameservers={ins.nameservers} provider={domain.dnsHostName || domain.registrar || 'your domain provider'} />
                  </div>
                </>
              )}
              {ins?.method === 'saas-cname' && ins.records && <SimpleSetup domain={domain} ins={ins} />}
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
                if (await confirm({ title: `Remove ${domain.hostname}?`, description: domain.method === 'saas-cname' ? 'The domain is disconnected from its website. You can then delete the CNAME record at your domain provider.' : 'The domain is disconnected from its website. DNS records in Cloudflare (including email) are left untouched.', danger: true, confirmLabel: 'Remove domain' }))
                  run('remove', () => api(`/api/domains/${encodeURIComponent(domain.id)}`, { method: 'DELETE' }), 'Domain removed').then(onClose)
              }}
            >
              <Trash2 /> Remove
            </Button>
            <Button variant="outline" loading={busy === 'verify'} disabled={!can('owner')} onClick={() => run('verify', () => api(`/api/domains/${encodeURIComponent(domain.id)}/verify`, { body: {} }))}>
              {busy === 'verify' ? <Loader2 className="animate-spin" /> : <RefreshCw />} {domain.method === 'saas-cname' ? 'Check connection' : 'Check now'}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Step({ state, title, children }: { state: 'done' | 'active' | 'todo'; title: string; children?: React.ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <span className="mt-0.5">
        {state === 'done' ? <CheckCircle2 className="h-4 w-4 text-success" /> : state === 'active' ? <Loader2 className="h-4 w-4 animate-spin text-warning" /> : <Circle className="h-4 w-4 text-subtle" />}
      </span>
      <div className="min-w-0">
        <div className={cn('font-medium', state === 'todo' && 'text-subtle')}>{title}</div>
        {children && <div className="text-[12px] text-muted">{children}</div>}
      </div>
    </li>
  )
}

/** DNS-record (CNAME) mode: progress, the one record to add, a guide for the user's provider, and root forwarding. */
function SimpleSetup({ domain, ins }: { domain: Domain; ins: DomainDetail['instructions'] }) {
  const detected = ins.dnsProviderId || domain.dnsProviderId || 'generic'
  const [pid, setPid] = useState(detected)
  const [showBackup, setShowBackup] = useState(false)
  const [showSetup, setShowSetup] = useState(false)
  const provider = providerById(pid)
  const c = ins.check
  const record = ins.records![0]
  const apex = domain.apexDomain
  const live = domain.connectionStatus === 'connected'
  const dnsOk = c?.dns === 'ok' || !!c?.verified
  const states: ('done' | 'active' | 'todo')[] = [dnsOk ? 'done' : 'active', c?.verified ? 'done' : dnsOk ? 'active' : 'todo', c?.https ? 'done' : c?.verified ? 'active' : 'todo', live ? 'done' : c?.https ? 'active' : 'todo']
  const fill = (t: string) => t.replaceAll('{www}', domain.hostname)
  return (
    <div className="flex flex-col gap-4">
      <div className={cn('rounded-lg border p-3', live ? 'border-success/40 bg-success/5' : 'border-border')}>
        <ol className="flex flex-col gap-2.5">
          <Step state={states[0]} title="DNS record found">{!dnsOk && (c?.problem || 'Add the record below.')}</Step>
          <Step state={states[1]} title="Domain verified">{states[1] === 'active' && c?.problem}</Step>
          <Step state={states[2]} title="Secure (HTTPS)">{states[2] === 'active' && c?.problem}</Step>
          <Step state={states[3]} title={live ? `Live at ${domain.hostname}` : 'Live'}>
            {live ? (
              <a href={`https://${domain.hostname}/`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">Open site <ExternalLink className="h-3 w-3" /></a>
            ) : !domain.websiteId ? 'Choose a website above so the domain has something to show.' : null}
          </Step>
          {domain.forwardApex && (
            <Step state={c?.apexForward === 'ok' ? 'done' : 'todo'} title={`${apex} forwards to ${domain.hostname}`}>
              {c?.apexForward === 'ok' ? null : c?.apexLocation ? `Right now ${apex} redirects to ${c.apexLocation}. Change the forwarding (step 2 below).` : 'Optional but recommended — set up forwarding (step 2 below).'}
            </Step>
          )}
        </ol>
        {!live && <p className="mt-3 text-[11px] text-subtle">We check automatically every few seconds while this window is open. New records usually work within minutes; some providers take up to an hour.</p>}
      </div>

      {live && (
        <button type="button" onClick={() => setShowSetup((v) => !v)} className="inline-flex w-fit cursor-pointer items-center gap-1 text-[12px] text-subtle hover:text-foreground">
          <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', showSetup && 'rotate-180')} /> DNS setup details
        </button>
      )}
      {(!live || showSetup) && <div className="rounded-lg border border-border p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="font-medium">{domain.forwardApex ? 'Step 1 — ' : ''}Add this record</div>
          <label className="flex items-center gap-2 text-[12px] text-muted">
            My domain is at
            <NativeSelect value={pid} onChange={(e) => setPid(e.target.value)} className="h-7 w-auto py-0 text-[12px]">
              {DNS_PROVIDERS.map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === detected ? ' (detected)' : ''}</option>)}
              <option value="generic">Somewhere else</option>
            </NativeSelect>
          </label>
        </div>
        <div className="mb-3 overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-[12px]">
            <thead className="bg-panel-2 text-subtle">
              <tr><th className="px-3 py-2 font-medium">Type</th><th className="px-3 py-2 font-medium">Host / Name</th><th className="px-3 py-2 font-medium">Value / Points to</th><th className="px-3 py-2 font-medium">TTL</th></tr>
            </thead>
            <tbody>
              <tr>
                <td className="px-3 py-2 font-mono">CNAME</td>
                <td className="px-3 py-2"><Copyable value={provider.hostStyle === 'full' ? record.fullName || record.name : record.name} /></td>
                <td className="px-3 py-2"><Copyable value={record.content} /></td>
                <td className="px-3 py-2 text-muted">Default</td>
              </tr>
            </tbody>
          </table>
        </div>
        <ol className="list-decimal space-y-1.5 pl-5 text-[13px] text-muted">
          {provider.dns.map((t) => <li key={t}>{fill(t)}</li>)}
          <li>Come back here — we’ll pick it up automatically, or press <b className="text-foreground">Check connection</b>.</li>
        </ol>
        <p className="mt-2 text-[12px] text-subtle">If your provider adds the domain to the name on its own, “{record.name}” is right. If it asks for the full name, use “{record.fullName || domain.hostname}”. Don’t change MX or other records — your email keeps working.</p>
        {provider.url && (
          <a href={provider.url} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-[12px] text-primary hover:underline">Open {provider.name} <ExternalLink className="h-3 w-3" /></a>
        )}
      </div>}

      {domain.forwardApex && (!live || showSetup || c?.apexForward !== 'ok') && (
        <div className="rounded-lg border border-border p-3">
          <div className="mb-2 font-medium">Step 2 — forward {apex} to {domain.hostname}</div>
          <p className="mb-2 text-[12px] text-muted">So people who type {apex} (without www) reach your site.</p>
          <ol className="list-decimal space-y-1.5 pl-5 text-[13px] text-muted">
            {provider.forward.map((t) => <li key={t}>{fill(t)}</li>)}
          </ol>
        </div>
      )}

      {ins.backupRecords && ins.backupRecords.length > 0 && !live && (
        <div>
          <button type="button" onClick={() => setShowBackup((b) => !b)} className="inline-flex cursor-pointer items-center gap-1 text-[12px] text-subtle hover:text-foreground">
            <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', showBackup && 'rotate-180')} /> Stuck on “Verifying” for over an hour?
          </button>
          {showBackup && (
            <div className="mt-2 flex flex-col gap-2">
              <p className="text-[12px] text-muted">Some providers hide CNAME records behind their own proxy. Adding these TXT records too lets us verify the domain another way. Leave the CNAME in place.</p>
              <RecordTable records={ins.backupRecords} />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

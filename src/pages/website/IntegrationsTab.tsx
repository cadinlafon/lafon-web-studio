import { collection, getDocs, query, where } from 'firebase/firestore'
import { BarChart3, ExternalLink, Hash, Mail, MessageSquare, Webhook } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/app/auth'
import { Button } from '@/components/ui/button'
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, Spinner } from '@/components/ui/card'
import { Field, Input, NativeSelect, Switch } from '@/components/ui/input'
import { db } from '@/lib/firebase'
import { errorMessage } from '@/lib/utils'
import { getIntegrations, mailchimpLists, saveIntegrations, testIntegration, type IntegrationPatch } from '@/services/publishing'
import { updateWebsite } from '@/services/websites'
import { cleanTrackingId, TRACKING_PATTERNS, trackingErrors, type IntegrationKind, type MaskedIntegrations, type TrackingSettings } from '@/shared/integrations'
import type { Website } from '@/shared/types'

type FormRef = { formId: string; name: string; pagePath: string }

export function IntegrationsTab({ site }: { site: Website }) {
  const { can, workspaceId } = useAuth()
  const admin = can('admin')
  const [forms, setForms] = useState<FormRef[]>([])
  const [cfg, setCfg] = useState<MaskedIntegrations | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    if (!workspaceId) return
    getDocs(query(collection(db, 'forms'), where('workspaceId', '==', workspaceId), where('websiteId', '==', site.id)))
      .then((s) => setForms(s.docs.map((d) => d.data() as FormRef).sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => setForms([]))
  }, [workspaceId, site.id])
  useEffect(() => {
    if (!admin) return
    getIntegrations(site.id).then(setCfg).catch((e) => setLoadError(errorMessage(e)))
  }, [site.id, admin])

  const save = async (patch: IntegrationPatch, okMessage = 'Saved') => {
    try {
      setCfg(await saveIntegrations(site.id, patch))
      toast.success(okMessage)
      return true
    } catch (e) {
      toast.error(errorMessage(e))
      return false
    }
  }
  const test = async (kind: IntegrationKind) => {
    try {
      toast.success((await testIntegration(site.id, kind)).message)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <TrackingCard site={site} readOnly={!admin} />
      {!admin ? (
        <Card>
          <CardContent className="py-6 text-[13px] text-muted">Only admins and owners can view or change form integrations.</CardContent>
        </Card>
      ) : loadError ? (
        <Card>
          <CardContent className="py-6 text-[13px] text-danger">Couldn’t load integrations: {loadError}</CardContent>
        </Card>
      ) : !cfg ? (
        <Spinner />
      ) : (
        <>
          <MailchimpCard site={site} cfg={cfg} forms={forms} save={save} test={test} />
          <HookCard
            kind="slack"
            icon={<Hash />}
            title="Slack"
            description="Post each new form submission to a Slack channel."
            placeholder="https://hooks.slack.com/services/…"
            help={<a className="text-primary hover:underline" href="https://api.slack.com/messaging/webhooks" target="_blank" rel="noreferrer">Create an incoming webhook <ExternalLink className="inline h-3 w-3" /></a>}
            cfg={cfg}
            forms={forms}
            save={save}
            test={test}
          />
          <HookCard
            kind="discord"
            icon={<MessageSquare />}
            title="Discord"
            description="Post each new form submission to a Discord channel."
            placeholder="https://discord.com/api/webhooks/…"
            help={<span>In Discord: channel settings → Integrations → Webhooks → New webhook → Copy URL.</span>}
            cfg={cfg}
            forms={forms}
            save={save}
            test={test}
          />
          <HookCard
            kind="webhook"
            icon={<Webhook />}
            title="Webhook (Zapier, Make, n8n, Google Sheets…)"
            description="Send each submission as JSON to any URL. Use it to connect free tools such as Zapier, Make, n8n, or a Google Sheets Apps Script."
            placeholder="https://hooks.zapier.com/…"
            help={<span>Payload: {'{ event, site, form: { id, name }, page, submittedAt, data, fields }'}. With a signing secret, requests include <code className="font-mono">X-LPS-Signature: sha256=&lt;base64url HMAC of the body&gt;</code>.</span>}
            cfg={cfg}
            forms={forms}
            save={save}
            test={test}
            withSecret
          />
        </>
      )}
    </div>
  )
}

function CardHead({ icon, title, description, badge }: { icon: ReactNode; title: string; description: ReactNode; badge?: ReactNode }) {
  return (
    <CardHeader>
      <div className="flex items-center gap-2">
        <span className="text-muted [&_svg]:h-4 [&_svg]:w-4">{icon}</span>
        <CardTitle>{title}</CardTitle>
        {badge}
      </div>
      <CardDescription>{description}</CardDescription>
    </CardHeader>
  )
}

/* ------------------------------------------------------------------ tracking */

function TrackingCard({ site, readOnly }: { site: Website; readOnly: boolean }) {
  const [t, setT] = useState<TrackingSettings>(site.settings?.tracking || {})
  const [busy, setBusy] = useState(false)
  useEffect(() => setT(site.settings?.tracking || {}), [site.settings?.tracking])
  const fields: [keyof TrackingSettings, string, ReactNode][] = [
    ['googleAnalyticsId', 'Google Analytics 4', <>Admin → Data streams → your web stream → <b>Measurement ID</b>.</>],
    ['clarityId', 'Microsoft Clarity', <>Clarity → Settings → Overview → <b>Project ID</b> (heatmaps and session recordings).</>],
    ['gtmId', 'Google Tag Manager (optional)', <>Only if you manage tags in GTM. Don’t also add GA4 above if GTM already loads it.</>],
    ['metaPixelId', 'Meta Pixel (optional)', <>Events Manager → Data sources → your pixel → <b>Pixel ID</b>.</>],
  ]
  const save = async () => {
    const errs = trackingErrors(t)
    if (errs.length) return toast.error(errs[0])
    const clean: TrackingSettings = {}
    for (const [k] of fields) if (t[k]) clean[k] = cleanTrackingId(k, t[k])
    setBusy(true)
    try {
      await updateWebsite(site.id, { settings: { ...site.settings, tracking: clean } })
      toast.success('Tracking saved. Publish the website to add it to the live pages.')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  const active = fields.filter(([k]) => site.settings?.tracking?.[k]).length
  return (
    <Card>
      <CardHead
        icon={<BarChart3 />}
        title="Analytics & tracking"
        badge={active > 0 && <Badge variant="success">{active} active</Badge>}
        description="Free analytics tools added to every published page (not to previews or the editor). The built-in privacy-friendly analytics in Settings keep working alongside them."
      />
      <CardContent className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
          {fields.map(([k, label, hint]) => {
            const v = t[k] || ''
            const bad = !!v && !cleanTrackingId(k, v)
            return (
              <Field key={k} label={label} hint={hint} error={bad ? `Expected something like ${TRACKING_PATTERNS[k].example}` : undefined}>
                <Input disabled={readOnly} value={v} placeholder={TRACKING_PATTERNS[k].example} className="font-mono" onChange={(e) => setT({ ...t, [k]: e.target.value.trim() })} />
              </Field>
            )
          })}
        </div>
        <p className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-[12px] leading-relaxed text-muted">
          Google Analytics, Clarity and Meta Pixel set cookies. If you have visitors in the EU/UK or California, you may need a cookie consent banner — add one with your consent tool’s snippet under Settings → Custom code.
        </p>
        {!readOnly && (
          <div>
            <Button loading={busy} onClick={save}>
              Save tracking
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/* ------------------------------------------------------------------ form scope */

function FormScope({ forms, value, onChange, emailOnly }: { forms: FormRef[]; value: string[]; onChange: (v: string[]) => void; emailOnly?: boolean }) {
  const all = value.length === 0
  return (
    <Field label="Forms" hint={forms.length ? undefined : 'Forms appear here after you publish a page that has one.'}>
      <div className="flex flex-col gap-1.5 text-[13px]">
        <label className="flex items-center gap-2">
          <input type="radio" checked={all} onChange={() => onChange([])} />
          {emailOnly ? 'All forms with an email field' : 'All forms'}
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" checked={!all} disabled={!forms.length} onChange={() => onChange(forms.slice(0, 1).map((f) => f.formId))} />
          Only selected forms
        </label>
        {!all && (
          <div className="ml-6 flex flex-col gap-1">
            {forms.map((f) => (
              <label key={f.formId} className="flex items-center gap-2 text-muted">
                <input type="checkbox" checked={value.includes(f.formId)} onChange={(e) => onChange(e.target.checked ? [...value, f.formId] : value.filter((x) => x !== f.formId))} />
                {f.name} <span className="font-mono text-[11px] text-subtle">{f.pagePath}</span>
              </label>
            ))}
          </div>
        )}
      </div>
    </Field>
  )
}

/* ------------------------------------------------------------------ mailchimp */

function MailchimpCard({ site, cfg, forms, save, test }: { site: Website; cfg: MaskedIntegrations; forms: FormRef[]; save: (p: IntegrationPatch, ok?: string) => Promise<boolean>; test: (k: IntegrationKind) => void }) {
  const mc = cfg.mailchimp
  const [apiKey, setApiKey] = useState('')
  const [lists, setLists] = useState<{ id: string; name: string; members: number }[] | null>(null)
  const [listId, setListId] = useState(mc?.listId || '')
  const [doubleOptIn, setDoubleOptIn] = useState(mc?.doubleOptIn ?? true)
  const [tags, setTags] = useState(mc?.tags || '')
  const [formIds, setFormIds] = useState<string[]>(mc?.formIds || [])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)

  const loadLists = async () => {
    setLoading(true)
    try {
      const r = await mailchimpLists(site.id, apiKey || undefined)
      setLists(r.lists)
      if (!listId && r.lists[0]) setListId(r.lists[0].id)
      if (!r.lists.length) toast.message('No audiences in this Mailchimp account yet — create one in Mailchimp first.')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setLoading(false)
    }
  }
  const submit = async (enabled: boolean) => {
    setBusy(true)
    const listName = lists?.find((l) => l.id === listId)?.name ?? mc?.listName
    const ok = await save({ mailchimp: { enabled, apiKey: apiKey || undefined, listId, listName, doubleOptIn, tags, formIds } }, enabled ? 'Mailchimp connected — new signups will be added to your audience.' : 'Mailchimp settings saved')
    if (ok) setApiKey('')
    setBusy(false)
  }

  return (
    <Card>
      <CardHead
        icon={<Mail />}
        title="Mailchimp"
        badge={mc?.enabled ? <Badge variant="success">On</Badge> : mc?.configured ? <Badge>Off</Badge> : null}
        description="Add people who submit your forms (newsletter signups, contact forms) to a Mailchimp audience. Mailchimp’s free plan covers up to 500 contacts."
      />
      <CardContent className="flex flex-col gap-4">
        <Field
          label="API key"
          hint={
            <>
              {mc?.configured ? `Saved key ${mc.hint}. Leave empty to keep it. ` : ''}In Mailchimp: profile → Extras → API keys → Create A Key.{' '}
              <a className="text-primary hover:underline" href="https://mailchimp.com/help/about-api-keys/" target="_blank" rel="noreferrer">
                Help <ExternalLink className="inline h-3 w-3" />
              </a>
            </>
          }
        >
          <div className="flex gap-2">
            <Input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value.trim())} placeholder={mc?.configured ? `${mc.hint} (saved)` : 'xxxxxxxxxxxxxxxx-us21'} className="font-mono" />
            <Button variant="outline" loading={loading} disabled={!apiKey && !mc?.configured} onClick={loadLists}>
              Load audiences
            </Button>
          </div>
        </Field>
        <Field label="Audience">
          {lists ? (
            <NativeSelect value={listId} onChange={(e) => setListId(e.target.value)}>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} ({l.members.toLocaleString()} contacts)
                </option>
              ))}
            </NativeSelect>
          ) : (
            <div className="text-[13px] text-muted">{mc?.listId ? `${mc.listName || mc.listId}` : 'Click “Load audiences” to choose one.'}</div>
          )}
        </Field>
        <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
          <Field label="Tags (optional)" hint="Comma-separated. The form’s name is always added as a tag too.">
            <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="website, lead" />
          </Field>
          <Field label="Confirmation email" hint="Double opt-in: Mailchimp emails new contacts to confirm before they’re subscribed. Recommended.">
            <div className="flex items-center gap-2 pt-1 text-[13px]">
              <Switch checked={doubleOptIn} onChange={setDoubleOptIn} label="Double opt-in" />
              {doubleOptIn ? 'Ask to confirm (double opt-in)' : 'Subscribe immediately'}
            </div>
          </Field>
        </div>
        <FormScope forms={forms} value={formIds} onChange={setFormIds} emailOnly />
        <p className="text-[12px] text-muted">Names are sent as FNAME/LNAME when the form has a “name”, “first name” or “last name” field. Submissions marked as spam are never sent.</p>
        <div className="flex flex-wrap gap-2">
          {mc?.enabled ? (
            <>
              <Button loading={busy} onClick={() => submit(true)}>
                Save
              </Button>
              <Button variant="outline" onClick={() => test('mailchimp')}>
                Test connection
              </Button>
              <Button variant="ghost" onClick={() => submit(false)}>
                Turn off
              </Button>
            </>
          ) : (
            <Button loading={busy} disabled={!listId || (!apiKey && !mc?.configured)} onClick={() => submit(true)}>
              Connect Mailchimp
            </Button>
          )}
          {mc?.configured && (
            <Button variant="ghost" className="text-danger" onClick={() => save({ mailchimp: null }, 'Mailchimp disconnected and key deleted')}>
              Remove key
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

/* ------------------------------------------------------------------ webhooks */

function HookCard(props: {
  kind: 'slack' | 'discord' | 'webhook'
  icon: ReactNode
  title: string
  description: string
  placeholder: string
  help: ReactNode
  cfg: MaskedIntegrations
  forms: FormRef[]
  save: (p: IntegrationPatch, ok?: string) => Promise<boolean>
  test: (k: IntegrationKind) => void
  withSecret?: boolean
}) {
  const c = props.cfg[props.kind]
  const [url, setUrl] = useState('')
  const [secret, setSecret] = useState('')
  const [formIds, setFormIds] = useState<string[]>(c?.formIds || [])
  const [busy, setBusy] = useState(false)
  const submit = async (enabled: boolean) => {
    setBusy(true)
    const ok = await props.save({ [props.kind]: { enabled, url: url || undefined, formIds, ...(props.withSecret && secret ? { secret } : {}) } } as IntegrationPatch, enabled ? `${props.title.split(' ')[0]} is on` : 'Saved')
    if (ok) {
      setUrl('')
      setSecret('')
    }
    setBusy(false)
  }
  return (
    <Card>
      <CardHead icon={props.icon} title={props.title} badge={c?.enabled ? <Badge variant="success">On</Badge> : c?.configured ? <Badge>Off</Badge> : null} description={props.description} />
      <CardContent className="flex flex-col gap-4">
        <Field label="URL" hint={<>{c?.configured ? `Saved (${props.kind === 'webhook' ? c.url : c.hint}). Leave empty to keep it. ` : ''}{props.help}</>}>
          <Input type={props.kind === 'webhook' ? 'url' : 'password'} autoComplete="off" value={url} onChange={(e) => setUrl(e.target.value.trim())} placeholder={c?.configured ? 'Saved — paste a new URL to replace it' : props.placeholder} className="font-mono" />
        </Field>
        {props.withSecret && (
          <Field label="Signing secret (optional)" hint={c?.hint ? 'A secret is saved. Enter a new one to replace it.' : 'Lets your endpoint verify requests really came from your site.'}>
            <Input type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} />
          </Field>
        )}
        <FormScope forms={props.forms} value={formIds} onChange={setFormIds} />
        <div className="flex flex-wrap gap-2">
          {c?.enabled ? (
            <>
              <Button loading={busy} onClick={() => submit(true)}>
                Save
              </Button>
              <Button variant="outline" onClick={() => props.test(props.kind)}>
                Send test
              </Button>
              <Button variant="ghost" onClick={() => submit(false)}>
                Turn off
              </Button>
            </>
          ) : (
            <Button loading={busy} disabled={!url && !c?.configured} onClick={() => submit(true)}>
              Turn on
            </Button>
          )}
          {c?.configured && (
            <Button variant="ghost" className="text-danger" onClick={() => props.save({ [props.kind]: null } as IntegrationPatch, 'Removed')}>
              Remove
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

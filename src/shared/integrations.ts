/**
 * Third-party integrations shared by the editor and the Worker.
 *
 * Tracking IDs (Google Analytics, Microsoft Clarity, Google Tag Manager, Meta Pixel) are public values
 * stored in website.settings.tracking and turned into <script> tags at publish time. Every ID is checked
 * against a strict pattern before it is written into HTML, so a bad value can never inject markup.
 *
 * Form integrations (Mailchimp, webhooks, Slack, Discord) hold secrets, so they live in the server-only
 * Firestore collection `integrations/{websiteId}` and are only read and written by the Worker.
 */

export type TrackingSettings = {
  googleAnalyticsId?: string
  clarityId?: string
  gtmId?: string
  metaPixelId?: string
}

export const TRACKING_PATTERNS: Record<keyof TrackingSettings, { re: RegExp; example: string; label: string }> = {
  googleAnalyticsId: { re: /^G-[A-Z0-9]{4,15}$/, example: 'G-ABC123XYZ9', label: 'Google Analytics 4 measurement ID' },
  clarityId: { re: /^[a-z0-9]{6,16}$/, example: 'k3j9x2abcd', label: 'Microsoft Clarity project ID' },
  gtmId: { re: /^GTM-[A-Z0-9]{4,12}$/, example: 'GTM-AB12CD3', label: 'Google Tag Manager container ID' },
  metaPixelId: { re: /^\d{8,20}$/, example: '123456789012345', label: 'Meta Pixel ID' },
}

/** Normalize what people paste (spaces, lowercase G-…) and return '' when it is not a valid ID. */
export function cleanTrackingId(kind: keyof TrackingSettings, value: unknown): string {
  let v = String(value ?? '').trim()
  if (kind === 'clarityId') v = v.toLowerCase()
  else v = v.toUpperCase()
  return TRACKING_PATTERNS[kind].re.test(v) ? v : ''
}

export function trackingErrors(t: TrackingSettings | undefined): string[] {
  const out: string[] = []
  for (const k of Object.keys(TRACKING_PATTERNS) as (keyof TrackingSettings)[]) {
    const v = t?.[k]
    if (v && !cleanTrackingId(k, v)) out.push(`${TRACKING_PATTERNS[k].label} looks wrong (example: ${TRACKING_PATTERNS[k].example}).`)
  }
  return out
}

/** Tags for <head>. Only valid IDs are used; everything else is skipped. */
export function trackingHead(t: TrackingSettings | undefined): string {
  if (!t) return ''
  const ga = cleanTrackingId('googleAnalyticsId', t.googleAnalyticsId)
  const clarity = cleanTrackingId('clarityId', t.clarityId)
  const gtm = cleanTrackingId('gtmId', t.gtmId)
  const pixel = cleanTrackingId('metaPixelId', t.metaPixelId)
  const out: string[] = []
  if (gtm)
    out.push(
      `<script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtm}');</script>`,
    )
  if (ga)
    out.push(
      `<script async src="https://www.googletagmanager.com/gtag/js?id=${ga}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${ga}');</script>`,
    )
  if (clarity)
    out.push(
      `<script>(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${clarity}");</script>`,
    )
  if (pixel)
    out.push(
      `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${pixel}');fbq('track','PageView');</script>`,
    )
  return out.join('\n')
}

/** Tags right after <body> (the Tag Manager / Pixel no-JS fallbacks). */
export function trackingBody(t: TrackingSettings | undefined): string {
  if (!t) return ''
  const gtm = cleanTrackingId('gtmId', t.gtmId)
  const pixel = cleanTrackingId('metaPixelId', t.metaPixelId)
  return [
    gtm && `<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${gtm}" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>`,
    pixel && `<noscript><img height="1" width="1" style="display:none" alt="" src="https://www.facebook.com/tr?id=${pixel}&amp;ev=PageView&amp;noscript=1"></noscript>`,
  ]
    .filter(Boolean)
    .join('\n')
}

/* ------------------------------------------------------------------ form integrations */

export type MailchimpConfig = {
  enabled: boolean
  apiKey: string
  listId: string
  listName?: string
  /** Send a confirmation email first (recommended; required for EU visitors in many cases). */
  doubleOptIn: boolean
  /** Comma-separated tags added to every new subscriber. */
  tags?: string
  /** Form ids to sync. Empty = every form that has an email field. */
  formIds?: string[]
}
export type WebhookConfig = { enabled: boolean; url: string; secret?: string; formIds?: string[] }
export type ChatHookConfig = { enabled: boolean; url: string; formIds?: string[] }

export type FormIntegrations = {
  mailchimp?: MailchimpConfig
  webhook?: WebhookConfig
  slack?: ChatHookConfig
  discord?: ChatHookConfig
}
export type IntegrationKind = keyof FormIntegrations

/** Values shown to the browser: secrets are replaced by a masked hint. */
export type MaskedIntegrations = {
  [K in IntegrationKind]?: Omit<NonNullable<FormIntegrations[K]>, 'apiKey' | 'secret' | 'url'> & { configured: boolean; hint?: string; url?: string }
}

export function mailchimpDc(apiKey: string): string | null {
  const dc = /-([a-z]{2,4}\d{1,3})$/.exec(apiKey.trim())?.[1]
  return dc || null
}

export function validHookUrl(kind: 'webhook' | 'slack' | 'discord', url: string): boolean {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return false
  }
  if (u.protocol !== 'https:' || u.username || u.password) return false
  if (kind === 'slack') return u.hostname === 'hooks.slack.com' && u.pathname.startsWith('/services/')
  if (kind === 'discord') return /^(discord|discordapp)\.com$/.test(u.hostname) && u.pathname.startsWith('/api/webhooks/')
  // Generic webhooks: public hostnames only (no IPs, localhost or internal names).
  const h = u.hostname.toLowerCase()
  if (!h.includes('.') || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || /^[\d.]+$/.test(h) || h.includes(':')) return false
  return true
}

export function appliesTo(cfg: { formIds?: string[] } | undefined, formId: string): boolean {
  return !cfg?.formIds?.length || cfg.formIds.includes(formId)
}

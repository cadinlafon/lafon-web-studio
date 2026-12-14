/**
 * Where a domain's DNS is managed (worked out from its nameservers), with plain-language steps for
 * adding a record and for forwarding the root domain. Shared by the Worker (detection) and the editor (guides).
 * Menu names change over time, so steps say what to look for rather than promising exact button labels.
 */
export type DnsProvider = {
  id: string
  name: string
  /** Matches the domain's nameservers (lowercased, joined by spaces). */
  ns: RegExp
  /** Where the user signs in to manage domains. */
  url?: string
  /** Steps to open the DNS records screen. */
  dns: string[]
  /** Steps to forward the root domain to www (empty when the provider has no forwarding tool). */
  forward: string[]
  /** Some providers want the host as "www", others as the full "www.example.com". */
  hostStyle?: 'short' | 'full'
}

const ADD = 'Add a new record: Type CNAME, Host/Name and Value/Points to exactly as shown above. Leave TTL at its default. Save.'
const REPLACE = 'If a "www" record already exists (CNAME or A), edit it or delete it first: a name can only have one CNAME.'

export const DNS_PROVIDERS: DnsProvider[] = [
  {
    id: 'godaddy',
    name: 'GoDaddy',
    ns: /domaincontrol\.com/,
    url: 'https://dcc.godaddy.com/control/portfolio',
    dns: ['Sign in to GoDaddy and open My Products → Domains (Domain Portfolio).', 'Select your domain, then open the DNS tab (DNS Records).', REPLACE, ADD],
    forward: ['In the same DNS screen, open the Forwarding tab (or "Domain forwarding").', 'Add forwarding for the root domain to https://{www} — choose Permanent (301), and "Forward only" (not masking).', 'Save. GoDaddy may change the root domain\'s A record for you; that\'s expected.'],
  },
  {
    id: 'namecheap',
    name: 'Namecheap',
    ns: /registrar-servers\.com/,
    url: 'https://ap.www.namecheap.com/domains/list/',
    dns: ['Sign in to Namecheap and open Domain List.', 'Click Manage next to your domain, then open the Advanced DNS tab.', REPLACE, 'Click Add New Record → CNAME Record. Host: www. Value: the target shown above. TTL: Automatic. Click the green check to save.'],
    forward: ['On the Domain tab (next to Advanced DNS), find Redirect Domain.', 'Add a redirect: Source URL = your root domain, Destination = https://{www}, Permanent (301).', 'Save. Namecheap adds the records it needs automatically.'],
  },
  {
    id: 'squarespace',
    name: 'Squarespace Domains (formerly Google Domains)',
    ns: /googledomains\.com|squarespace(dns)?\.com|google\.com/,
    url: 'https://account.squarespace.com/domains',
    dns: ['Sign in to Squarespace Domains and select your domain.', 'Open DNS → DNS Settings.', REPLACE, 'Under Custom Records, click Add record. Host: www. Type: CNAME. Data: the target shown above. Save.'],
    forward: ['Open Website → Domain forwarding (or "Forwarding").', 'Add a rule forwarding the root domain (@) to https://{www}, permanent (301). Save.'],
  },
  {
    id: 'bluehost',
    name: 'Bluehost',
    ns: /bluehost\.com/,
    url: 'https://my.bluehost.com/',
    dns: ['Sign in to Bluehost and open Domains (left menu).', 'Choose your domain, then the DNS tab (DNS Records / Zone editor).', REPLACE, ADD],
    forward: ['In Domains, select your domain and look for Redirects (sometimes under Advanced → Redirects or cPanel → Domains → Redirects).', 'Redirect your root domain to https://{www} — Permanent (301). Save.'],
  },
  {
    id: 'hostgator',
    name: 'HostGator',
    ns: /hostgator\.com|websitewelcome\.com/,
    dns: ['Sign in to HostGator, open Domains → your domain → DNS (or cPanel → Zone Editor).', REPLACE, ADD],
    forward: ['In cPanel open Domains → Redirects.', 'Add a Permanent (301) redirect from your root domain to https://{www}.'],
  },
  {
    id: 'hostinger',
    name: 'Hostinger',
    ns: /dns-parking\.com|hostinger/,
    url: 'https://hpanel.hostinger.com/domains',
    dns: ['Sign in to hPanel and open Domains → your domain → DNS / Nameservers.', REPLACE, ADD],
    forward: ['In hPanel open your domain → Redirects (or Domain forwarding).', 'Forward the root domain to https://{www}, permanent (301).'],
  },
  {
    id: 'ionos',
    name: 'IONOS',
    ns: /ui-dns\.(com|de|org|biz)|1and1/,
    url: 'https://my.ionos.com/domains',
    dns: ['Sign in to IONOS and open Domains & SSL.', 'Click the gear (actions) next to your domain → DNS.', REPLACE, 'Click Add record → CNAME. Host name: www. Points to: the target shown above. Save.'],
    forward: ['In Domains & SSL, open the actions for your domain → Redirect / Forward domain.', 'Forward to https://{www} with an HTTP redirect (301).'],
  },
  {
    id: 'porkbun',
    name: 'Porkbun',
    ns: /porkbun\.com/,
    url: 'https://porkbun.com/account/domainsSpeedy',
    dns: ['Sign in to Porkbun and open Domain Management.', 'Next to your domain, click DNS (Edit DNS records).', REPLACE, 'Type: CNAME. Host: www. Answer: the target shown above. Add.'],
    forward: ['Next to your domain, open URL Forwarding.', 'Forward the root (leave Host blank) to https://{www}, Permanent (301), "Include path" on.'],
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    ns: /ns\.cloudflare\.com/,
    url: 'https://dash.cloudflare.com/',
    dns: ['Sign in to Cloudflare and open your domain → DNS → Records.', REPLACE, 'Add record: Type CNAME, Name www, Target the value shown above. Set Proxy status to DNS only (grey cloud). Save.'],
    forward: ['Open Rules → Redirect Rules → Create rule → "Redirect from root to WWW" template.', 'Make sure the root domain has a proxied (orange cloud) A record, e.g. 192.0.2.1, so the redirect can run. Deploy.'],
  },
  {
    id: 'wix',
    name: 'Wix',
    ns: /wixdns\.net/,
    url: 'https://manage.wix.com/account/domains',
    dns: ['Sign in to Wix and open Domains.', 'Click the ⋯ next to your domain → Manage DNS Records.', REPLACE, 'Under CNAME, click Add Record. Host name: www. Value: the target shown above. Save.'],
    forward: ['Wix forwards the root to www automatically only for sites hosted on Wix. Move the domain\'s DNS elsewhere, or point the root at Page Studio using nameservers (Advanced).'],
  },
  {
    id: 'hover',
    name: 'Hover',
    ns: /hover\.com/,
    url: 'https://www.hover.com/control_panel',
    dns: ['Sign in to Hover and select your domain.', 'Open the DNS tab.', REPLACE, 'Click Add A Record → choose CNAME. Hostname: www. Target: the value shown above. Save.'],
    forward: ['Open the Overview tab → Forwards (or "Forward this domain").', 'Forward the root domain to https://{www}. Save.'],
  },
  {
    id: 'route53',
    name: 'Amazon Route 53',
    ns: /awsdns/,
    dns: ['Open the AWS console → Route 53 → Hosted zones → your domain.', 'Create record: Record name www, Type CNAME, Value the target shown above. Create.'],
    forward: ['Route 53 has no simple forwarding. Use an S3 "redirect requests" bucket or CloudFront function to send the root to https://{www}.'],
  },
  {
    id: 'networksolutions',
    name: 'Network Solutions',
    ns: /worldnic\.com/,
    dns: ['Sign in to Network Solutions → My Domain Names → your domain → Manage → Advanced DNS (Manage Advanced DNS Records).', REPLACE, 'Under Host Aliases (CNAME), add: Alias www, Other Host the target shown above. Save.'],
    forward: ['In your domain\'s settings, open Edit Web Forwarding / Forward Domain and forward to https://{www}.'],
  },
  {
    id: 'dreamhost',
    name: 'DreamHost',
    ns: /dreamhost\.com/,
    dns: ['In the DreamHost panel open Websites → Manage Websites → your domain → DNS settings.', REPLACE, 'Add a custom record: Name www, Type CNAME, Value the target shown above.'],
    forward: ['Open Websites → Redirect and redirect your root domain to https://{www}.'],
  },
]

export const GENERIC_PROVIDER: DnsProvider = {
  id: 'generic',
  name: 'your domain provider',
  ns: /$^/,
  dns: ['Sign in where you bought (or manage) your domain.', 'Find the DNS settings — often called DNS, DNS Records, Zone Editor or Advanced DNS.', REPLACE, ADD],
  forward: ['Look for Forwarding, Redirect, or URL Redirect in your domain settings.', 'Forward the root domain to https://{www} as a permanent (301) redirect, keeping the path if asked.'],
}

export function detectDnsProvider(nameservers: string[]): DnsProvider {
  const all = nameservers.join(' ').toLowerCase()
  if (!all) return GENERIC_PROVIDER
  return DNS_PROVIDERS.find((p) => p.ns.test(all)) || GENERIC_PROVIDER
}

export function providerById(id: string | undefined): DnsProvider {
  return DNS_PROVIDERS.find((p) => p.id === id) || GENERIC_PROVIDER
}

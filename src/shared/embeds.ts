import { videoEmbedUrl } from './sanitize'

/**
 * Embeds: turn a pasted share link or embed code into something safe to put on a page.
 *
 * Known services become a plain <iframe> whose src we rebuild from validated pieces, so a pasted
 * snippet can never smuggle in extra attributes or scripts. Anything else ("Custom code") runs in a
 * sandboxed frame without same-origin access, so it can never read or change the page around it.
 */

export type EmbedKind =
  | 'auto'
  | 'youtube'
  | 'vimeo'
  | 'loom'
  | 'spotify'
  | 'soundcloud'
  | 'applemusic'
  | 'googlemaps'
  | 'googlecalendar'
  | 'googleforms'
  | 'googledocs'
  | 'calendly'
  | 'typeform'
  | 'figma'
  | 'codepen'
  | 'airtable'
  | 'instagram'
  | 'tiktok'
  | 'x'
  | 'custom'

export type EmbedProvider = {
  kind: Exclude<EmbedKind, 'auto'>
  label: string
  /** Shown in the empty block and the field placeholder. */
  hint: string
  example: string
  /** Default display: a fixed height in px, or an aspect ratio. */
  height?: number
  aspect?: string
}

export const EMBED_PROVIDERS: EmbedProvider[] = [
  { kind: 'youtube', label: 'YouTube', hint: 'Paste a YouTube link or the Share → Embed code.', example: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', aspect: '16/9' },
  { kind: 'vimeo', label: 'Vimeo', hint: 'Paste a Vimeo link or embed code.', example: 'https://vimeo.com/76979871', aspect: '16/9' },
  { kind: 'loom', label: 'Loom', hint: 'Paste a Loom share link or embed code.', example: 'https://www.loom.com/share/…', aspect: '16/9' },
  { kind: 'spotify', label: 'Spotify', hint: 'Paste a Spotify link (track, album, playlist, podcast) or Share → Embed code.', example: 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M', height: 352 },
  { kind: 'soundcloud', label: 'SoundCloud', hint: 'Paste a SoundCloud track/playlist link or Share → Embed code.', example: 'https://soundcloud.com/artist/track', height: 166 },
  { kind: 'applemusic', label: 'Apple Music', hint: 'Paste an Apple Music or Apple Podcasts link or embed code.', example: 'https://music.apple.com/us/album/…', height: 450 },
  { kind: 'googlemaps', label: 'Google Maps', hint: 'Type an address, or paste Google Maps → Share → Embed a map code.', example: '1600 Amphitheatre Pkwy, Mountain View, CA', height: 400 },
  { kind: 'googlecalendar', label: 'Google Calendar', hint: 'Paste the embed code from Calendar settings → Integrate calendar.', example: '<iframe src="https://calendar.google.com/calendar/embed?src=…">', height: 600 },
  { kind: 'googleforms', label: 'Google Forms', hint: 'Paste the form link or Send → <> Embed code.', example: 'https://docs.google.com/forms/d/e/…/viewform', height: 800 },
  { kind: 'googledocs', label: 'Google Docs / Sheets / Slides', hint: 'Use File → Share → Publish to web, then paste the link or embed code.', example: 'https://docs.google.com/presentation/d/e/…/pub', height: 560 },
  { kind: 'calendly', label: 'Calendly', hint: 'Paste your Calendly scheduling link or inline embed code.', example: 'https://calendly.com/your-name/30min', height: 700 },
  { kind: 'typeform', label: 'Typeform', hint: 'Paste your Typeform link or embed code.', example: 'https://form.typeform.com/to/abc123', height: 520 },
  { kind: 'figma', label: 'Figma', hint: 'Paste a Figma file or prototype link (Share → Copy link).', example: 'https://www.figma.com/design/…', height: 480 },
  { kind: 'codepen', label: 'CodePen', hint: 'Paste a CodePen link or embed code.', example: 'https://codepen.io/user/pen/abcdEF', height: 420 },
  { kind: 'airtable', label: 'Airtable', hint: 'Paste the embed code from Share view → Embed this view.', example: '<iframe src="https://airtable.com/embed/…">', height: 533 },
  { kind: 'instagram', label: 'Instagram post', hint: 'Paste an Instagram post or reel link (or its embed code).', example: 'https://www.instagram.com/p/abc123/', height: 640 },
  { kind: 'tiktok', label: 'TikTok', hint: 'Paste a TikTok video link or embed code.', example: 'https://www.tiktok.com/@user/video/1234567890', height: 740 },
  { kind: 'x', label: 'X (Twitter) post', hint: 'Paste a post link from x.com or twitter.com (or its embed code).', example: 'https://x.com/user/status/1234567890', height: 560 },
  { kind: 'custom', label: 'Custom embed code', hint: 'Paste any embed code (HTML, <iframe> or <script>). It runs in a safe sandboxed frame.', example: '<iframe src="https://…"></iframe>', height: 400 },
]

export const providerOf = (kind: string): EmbedProvider | undefined => EMBED_PROVIDERS.find((p) => p.kind === kind)

export type ResolvedEmbed =
  | { type: 'iframe'; src: string; provider: EmbedProvider; height?: number; aspect?: string; allow?: string }
  | { type: 'html'; html: string; provider: EmbedProvider; height?: number }
  | { type: 'empty'; provider?: EmbedProvider }
  | { type: 'error'; message: string; provider?: EmbedProvider }

const decode = (s: string) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')

/** The first iframe in pasted code: its src and height (if a plain number of px). */
export function iframeFromCode(code: string): { src: string; height?: number } | null {
  const tag = /<iframe\b[^>]*>/i.exec(code)?.[0]
  if (!tag) return null
  const src = /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag)
  if (!src) return null
  const h = /\sheight\s*=\s*["']?(\d{2,4})(?:px)?["']?/i.exec(tag)?.[1]
  return { src: decode(src[1] ?? src[2] ?? src[3] ?? '').trim(), height: h ? Number(h) : undefined }
}

/** The first https URL in the input: an iframe src, a blockquote cite/href, or the text itself. */
function firstUrl(code: string): { url: URL; height?: number } | null {
  const frame = iframeFromCode(code)
  const candidates = [frame?.src, /\b(?:cite|data-href|data-instgrm-permalink|data-video-id)\s*=\s*["']([^"']+)["']/i.exec(code)?.[1], /https?:\/\/[^\s"'<>]+/i.exec(decode(code))?.[0]]
  for (const c of candidates) {
    if (!c) continue
    try {
      const url = new URL(c.startsWith('//') ? `https:${c}` : c)
      if (url.protocol === 'https:' || url.protocol === 'http:') {
        url.protocol = 'https:'
        return { url, height: frame?.height }
      }
    } catch {
      /* not a URL */
    }
  }
  return null
}

const host = (u: URL) => u.hostname.toLowerCase().replace(/^www\./, '')
const isHost = (u: URL, ...hosts: string[]) => hosts.includes(host(u))
const MEDIA_ALLOW = 'autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write'

type Builder = (u: URL, raw: string) => string | null

const BUILDERS: Record<Exclude<EmbedKind, 'auto' | 'custom'>, Builder> = {
  youtube: (u) => (isHost(u, 'youtube.com', 'm.youtube.com', 'youtu.be', 'youtube-nocookie.com') ? youtubeUrl(u) : null),
  vimeo: (u) => (isHost(u, 'vimeo.com', 'player.vimeo.com') ? videoEmbedUrl(u.toString()) : null),
  loom: (u) => {
    if (!isHost(u, 'loom.com')) return null
    const id = u.pathname.split('/').filter(Boolean).pop() || ''
    return /^[a-f0-9]{16,40}$/.test(id) ? `https://www.loom.com/embed/${id}` : null
  },
  spotify: (u) => {
    if (!isHost(u, 'open.spotify.com')) return null
    const m = /^\/(?:embed\/)?(?:intl-[a-z-]+\/)?(track|album|playlist|episode|show|artist)\/([A-Za-z0-9]{10,40})/.exec(u.pathname)
    return m ? `https://open.spotify.com/embed/${m[1]}/${m[2]}` : null
  },
  soundcloud: (u) => {
    if (isHost(u, 'w.soundcloud.com') && u.pathname.startsWith('/player')) {
      const inner = u.searchParams.get('url')
      return inner && /^https:\/\/(api\.)?soundcloud\.com\//.test(inner) ? `https://w.soundcloud.com/player/?url=${encodeURIComponent(inner)}&visual=false` : null
    }
    if (isHost(u, 'soundcloud.com', 'on.soundcloud.com') && u.pathname.length > 1) return `https://w.soundcloud.com/player/?url=${encodeURIComponent(`https://soundcloud.com${u.pathname}`)}&visual=false`
    return null
  },
  applemusic: (u) => {
    if (isHost(u, 'embed.music.apple.com', 'embed.podcasts.apple.com')) return `https://${host(u)}${u.pathname}${u.search}`
    if (isHost(u, 'music.apple.com', 'podcasts.apple.com')) return `https://embed.${host(u)}${u.pathname}${u.search}`
    return null
  },
  googlemaps: (u) => {
    if (isHost(u, 'google.com') && u.pathname.startsWith('/maps/embed')) return `https://www.google.com${u.pathname}${u.search}`
    if (isHost(u, 'google.com', 'maps.google.com') && u.pathname.startsWith('/maps')) {
      // A normal Maps link: show the place it points at.
      const q = u.searchParams.get('q') || decodeURIComponent(/\/maps\/(?:place|search)\/([^/]+)/.exec(u.pathname)?.[1] || '').replace(/\+/g, ' ')
      const at = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(u.pathname)
      const query = q || (at ? `${at[1]},${at[2]}` : '')
      return query ? mapsSearch(query) : null
    }
    return null
  },
  googlecalendar: (u) => (isHost(u, 'calendar.google.com') && /^\/calendar\/(u\/\d+\/)?embed/.test(u.pathname) && u.searchParams.get('src') ? `https://calendar.google.com/calendar/embed${u.search}` : null),
  googleforms: (u) => {
    if (!isHost(u, 'docs.google.com') || !u.pathname.startsWith('/forms/')) return null
    const path = u.pathname.replace(/\/(edit|viewform|formResponse)?$/, '/viewform')
    return `https://docs.google.com${path}?embedded=true`
  },
  googledocs: (u) => {
    if (!isHost(u, 'docs.google.com') || !/^\/(document|spreadsheets|presentation)\//.test(u.pathname)) return null
    return `https://docs.google.com${u.pathname}${u.search}`
  },
  calendly: (u) => (isHost(u, 'calendly.com') && u.pathname.length > 1 ? `https://calendly.com${u.pathname}?hide_gdpr_banner=1` : null),
  typeform: (u) => (/(^|\.)typeform\.com$/.test(u.hostname) && u.pathname.startsWith('/to/') ? `https://${u.hostname}${u.pathname}` : null),
  figma: (u) => {
    if (isHost(u, 'embed.figma.com')) return `https://embed.figma.com${u.pathname}${u.search}`
    if (isHost(u, 'figma.com') && u.pathname.startsWith('/embed')) return `https://www.figma.com${u.pathname}${u.search}`
    if (isHost(u, 'figma.com') && /^\/(file|design|proto|board|slides)\//.test(u.pathname)) return `https://www.figma.com/embed?embed_host=lafon-page-studio&url=${encodeURIComponent(`https://www.figma.com${u.pathname}${u.search}`)}`
    return null
  },
  codepen: (u) => {
    if (!isHost(u, 'codepen.io')) return null
    const m = /^\/([\w-]+)\/(?:pen|embed|full|details)\/([\w-]+)/.exec(u.pathname)
    return m ? `https://codepen.io/${m[1]}/embed/${m[2]}?default-tab=result` : null
  },
  airtable: (u) => {
    if (!isHost(u, 'airtable.com')) return null
    if (u.pathname.startsWith('/embed/')) return `https://airtable.com${u.pathname}${u.search}`
    return /^\/(app\w+\/)?shr\w+/.test(u.pathname) ? `https://airtable.com/embed${u.pathname}` : null
  },
  instagram: (u) => {
    if (!isHost(u, 'instagram.com')) return null
    const m = /^\/(?:[\w.]+\/)?(p|reel|tv)\/([\w-]+)/.exec(u.pathname)
    return m ? `https://www.instagram.com/${m[1]}/${m[2]}/embed` : null
  },
  tiktok: (u) => {
    if (!isHost(u, 'tiktok.com')) return null
    const id = /\/(?:video|v2)\/(\d{8,25})/.exec(u.pathname)?.[1]
    return id ? `https://www.tiktok.com/embed/v2/${id}` : null
  },
  x: (u) => {
    if (!isHost(u, 'x.com', 'twitter.com', 'mobile.twitter.com', 'platform.twitter.com')) return null
    const id = /\/status(?:es)?\/(\d{1,25})/.exec(u.pathname)?.[1] || (u.pathname.startsWith('/embed/') ? u.searchParams.get('id') : null)
    return id && /^\d+$/.test(id) ? `https://platform.twitter.com/embed/Tweet.html?id=${id}&dnt=true` : null
  },
}

function youtubeUrl(u: URL): string | null {
  const h = host(u)
  let id = ''
  if (h === 'youtu.be') id = u.pathname.slice(1)
  else if (u.pathname.startsWith('/embed/') || u.pathname.startsWith('/shorts/') || u.pathname.startsWith('/live/')) id = u.pathname.split('/')[2] || ''
  else id = u.searchParams.get('v') || ''
  if (!/^[\w-]{6,20}$/.test(id)) return null
  const start = Number(u.searchParams.get('start') || u.searchParams.get('t')?.replace(/s$/, '') || 0)
  return `https://www.youtube-nocookie.com/embed/${id}${start > 0 && Number.isFinite(start) ? `?start=${Math.floor(start)}` : ''}`
}

const mapsSearch = (q: string) => `https://www.google.com/maps?q=${encodeURIComponent(q.trim().slice(0, 200))}&output=embed`

/** Turn what the user pasted into a safe embed. `auto` detects the service from the code. */
export function resolveEmbed(kind: string, input: unknown): ResolvedEmbed {
  const raw = String(input ?? '').trim()
  const chosen = providerOf(kind)
  if (!raw) return { type: 'empty', provider: chosen }

  if (kind === 'custom') return { type: 'html', html: raw, provider: chosen! }

  const found = firstUrl(raw)
  const tryKind = (k: Exclude<EmbedKind, 'auto' | 'custom'>): ResolvedEmbed | null => {
    const p = providerOf(k)!
    const src = found ? BUILDERS[k](found.url, raw) : null
    if (src) return { type: 'iframe', src, provider: p, height: p.aspect ? undefined : (found?.height ?? p.height), aspect: p.aspect, allow: MEDIA_ALLOW }
    return null
  }

  if (chosen && kind !== 'auto') {
    const hit = tryKind(chosen.kind as Exclude<EmbedKind, 'auto' | 'custom'>)
    if (hit) return hit
    // Google Maps also accepts a plain address.
    if (kind === 'googlemaps' && !/[<>]/.test(raw) && !found) return { type: 'iframe', src: mapsSearch(raw), provider: chosen, height: chosen.height }
    return { type: 'error', provider: chosen, message: `That doesn’t look like a ${chosen.label} link or embed code. ${chosen.hint}` }
  }

  // Auto: try every known service, then fall back to a sandboxed frame.
  for (const k of Object.keys(BUILDERS) as Exclude<EmbedKind, 'auto' | 'custom'>[]) {
    const hit = tryKind(k)
    if (hit) return hit
  }
  return { type: 'html', html: raw, provider: providerOf('custom')! }
}

/** The document for a sandboxed custom-code frame. */
export function sandboxDoc(html: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank"><style>html,body{margin:0}body{font-family:system-ui,sans-serif}iframe{max-width:100%}</style></head><body>${html}</body></html>`
}

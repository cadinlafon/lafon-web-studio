import { describe, expect, it } from 'vitest'
import { createConfig } from '../src/shared/blocks'
import { iframeFromCode, resolveEmbed } from '../src/shared/embeds'
import { renderDocument } from '../src/shared/render'

const src = (kind: string, input: string) => {
  const r = resolveEmbed(kind, input)
  return r.type === 'iframe' ? r.src : r.type
}

describe('embeds', () => {
  it('rebuilds known services from links and embed codes', () => {
    expect(src('youtube', 'https://youtu.be/dQw4w9WgXcQ?t=42')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=42')
    expect(src('youtube', '<iframe width="560" height="315" src="https://www.youtube.com/embed/dQw4w9WgXcQ?si=abc" onload="alert(1)"></iframe>')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
    expect(src('spotify', 'https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC?si=x')).toBe('https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC')
    expect(src('googlemaps', '<iframe src="https://www.google.com/maps/embed?pb=!1m18&amp;x=1" width="600" height="450"></iframe>')).toBe('https://www.google.com/maps/embed?pb=!1m18&x=1')
    expect(src('googlemaps', '10 Main St, Springfield')).toBe('https://www.google.com/maps?q=10%20Main%20St%2C%20Springfield&output=embed')
    expect(src('calendly', 'https://calendly.com/jane/30min')).toBe('https://calendly.com/jane/30min?hide_gdpr_banner=1')
    expect(src('x', 'https://x.com/jack/status/20')).toBe('https://platform.twitter.com/embed/Tweet.html?id=20&dnt=true')
    expect(src('instagram', '<blockquote class="instagram-media" data-instgrm-permalink="https://www.instagram.com/p/C1abcDEF/?utm_source=ig_embed"></blockquote><script async src="//www.instagram.com/embed.js"></script>')).toBe('https://www.instagram.com/p/C1abcDEF/embed')
    expect(src('codepen', 'https://codepen.io/team/pen/abcDEF')).toBe('https://codepen.io/team/embed/abcDEF?default-tab=result')
  })

  it('keeps the pasted iframe height', () => {
    const r = resolveEmbed('googlemaps', '<iframe src="https://www.google.com/maps/embed?pb=1" height="450"></iframe>')
    expect(r.type === 'iframe' && r.height).toBe(450)
    expect(iframeFromCode("<iframe src='https://a.example/x'>")?.src).toBe('https://a.example/x')
  })

  it('rejects the wrong service and unsafe schemes', () => {
    expect(resolveEmbed('youtube', 'https://vimeo.com/123').type).toBe('error')
    expect(resolveEmbed('youtube', '<iframe src="javascript:alert(1)"></iframe>').type).toBe('error')
    expect(resolveEmbed('spotify', 'https://evil.example/open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC').type).toBe('error')
  })

  it('auto-detects services and sandboxes everything else', () => {
    expect(src('auto', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
    expect(resolveEmbed('auto', '<script src="https://widget.example/x.js"></script>').type).toBe('html')
    expect(resolveEmbed('custom', 'https://youtu.be/dQw4w9WgXcQ').type).toBe('html')
    expect(resolveEmbed('auto', '  ').type).toBe('empty')
  })
})

describe('published embeds', () => {
  const html = renderDocument({
    config: createConfig(),
    website: { id: 'w', name: 'S', settings: {} } as never,
    page: { id: 'p', name: 'Home', slug: '', isHomepage: true },
    pages: [{ id: 'p', slug: '', isHomepage: true }],
    data: {
      root: { props: {} },
      content: [
        { type: 'EmbedSpotify', props: { id: 'a', code: '<iframe src="https://open.spotify.com/embed/album/1DFixLWuPkv3KT3TnV35m3" height="352" onload="steal()"></iframe>', style: {} } },
        { type: 'Embed', props: { id: 'b', code: '<script>alert(document.cookie)</script>', height: '200', style: {} } },
        { type: 'EmbedYoutube', props: { id: 'c', code: 'not a link', style: {} } },
      ],
    } as never,
    reusables: {},
    mode: 'publish',
  })
  it('renders clean iframes and sandboxes custom code', () => {
    expect(html).toContain('src="https://open.spotify.com/embed/album/1DFixLWuPkv3KT3TnV35m3"')
    expect(html).not.toContain('steal()')
    expect(html).toMatch(/<iframe[^>]*sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-presentation"[^>]*srcDoc|<iframe[^>]*srcdoc[^>]*sandbox/i)
    expect(html).not.toMatch(/<script>alert/)
    expect(html).not.toContain('class="lps-embed-cover"')
    expect(html).not.toContain('doesn’t look like')
  })
})

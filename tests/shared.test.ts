import { describe, expect, it } from 'vitest'
import { createConfig } from '../src/shared/blocks'
import { cloneWithNewIds, collectForms, makeLinkResolver, pageFile, pagePath, relativeHref, renderDocument, renderSitemap, walkItems } from '../src/shared/render'
import { safeCssValue, safeUrl, sanitizeRichText, videoEmbedUrl } from '../src/shared/sanitize'
import { styleCss } from '../src/shared/style'
import { TEMPLATES } from '../src/shared/templates'

const config = createConfig()

describe('sanitizeRichText', () => {
  it('keeps allowed formatting', () => {
    expect(sanitizeRichText('<p>Hi <strong>there</strong> <a href="https://x.com" target="_blank">x</a></p>')).toBe('<p>Hi <strong>there</strong> <a href="https://x.com" target="_blank" rel="noopener noreferrer">x</a></p>')
  })
  it('strips scripts, handlers and javascript: URLs', () => {
    const out = sanitizeRichText('<p onclick="x()">a</p><script>alert(1)</script><img src=x onerror=alert(1)><a href="jav&#x61;script:alert(1)">b</a><a href=" javascript:alert(1)">c</a>')
    expect(out).not.toMatch(/script|onerror|onclick|<img/i)
    expect(out).toContain('<a href="#">b</a>')
    expect(out).toContain('<a href="#">c</a>')
  })
  it('escapes stray angle brackets in text', () => {
    expect(sanitizeRichText('1 < 2 and <svg><script>x</script></svg>')).toBe('1 &lt; 2 and ')
  })
})

describe('safeUrl / css', () => {
  it('blocks dangerous schemes', () => {
    expect(safeUrl('javascript:alert(1)')).toBe('#')
    expect(safeUrl('java\nscript:alert(1)')).toBe('#')
    expect(safeUrl('//evil.com')).toBe('#')
    expect(safeUrl('/about/')).toBe('/about/')
    expect(safeUrl('mailto:a@b.co')).toBe('mailto:a@b.co')
  })
  it('cannot break out of a style block', () => {
    expect(safeCssValue('red;}</style><script>')).toBe('red/stylescript')
  })
  it('generates scoped responsive CSS', () => {
    const css = styleCss('Heading-abc', { base: { fontSize: '40px', textAlign: 'center' }, mobile: { fontSize: '28px', hidden: true } })
    expect(css).toContain('.u-Heading-abc{text-align:center;font-size:40px}')
    expect(css).toContain('@media (max-width:639px){.u-Heading-abc{display:none!important;font-size:28px}}')
  })
})

describe('video embeds', () => {
  it('accepts known providers only', () => {
    expect(videoEmbedUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
    expect(videoEmbedUrl('https://vimeo.com/123456')).toBe('https://player.vimeo.com/video/123456?dnt=1')
    expect(videoEmbedUrl('https://evil.com/embed')).toBeNull()
  })
})

describe('paths and links', () => {
  it('maps pages to files', () => {
    expect(pagePath({ slug: '', isHomepage: true })).toBe('/')
    expect(pageFile({ slug: 'about', isHomepage: false })).toBe('about/index.html')
    expect(pageFile({ slug: 'blog/post', isHomepage: false })).toBe('blog/post/index.html')
  })
  it('computes relative hrefs that work under any base path', () => {
    expect(relativeHref('/', '/about/')).toBe('about/')
    expect(relativeHref('/about/', '/')).toBe('../')
    expect(relativeHref('/a/b/', '/a/c/')).toBe('../c/')
    expect(relativeHref('/about/', '/about/')).toBe('./')
  })
  it('resolves page links', () => {
    const r = makeLinkResolver([{ id: 'p1', slug: '', isHomepage: true }, { id: 'p2', slug: 'contact', isHomepage: false }], '/', 'publish')
    expect(r({ kind: 'page', pageId: 'p2', anchor: 'form' })).toBe('contact/#form')
    expect(r({ kind: 'url', url: 'javascript:x' })).toBe('#')
  })
})

describe('templates render to valid static HTML', () => {
  for (const t of TEMPLATES) {
    it(t.name, () => {
      const pages = t.pages.map((p, i) => ({ id: `@slug:${p.isHomepage ? '' : p.slug}`, name: p.name, slug: p.slug, isHomepage: !!p.isHomepage || i === 0, seo: {} }))
      for (const [i, p] of t.pages.entries()) {
        const html = renderDocument({
          config,
          website: { id: 'w', name: t.name, globalStyles: t.globalStyles, seoDefaults: { description: 'desc' }, settings: { customJs: 'console.log("</script>")' } },
          page: pages[i],
          pages,
          data: { root: { props: {} }, content: p.content as never, zones: {} },
          reusables: {},
          mode: 'publish',
          siteOrigin: 'https://example.com',
          includeCustomCode: true,
        })
        expect(html.startsWith('<!doctype html>')).toBe(true)
        expect(html).toContain('<meta name="viewport"')
        expect(html).toContain('<link rel="canonical"')
        expect(html).not.toContain('noindex')
        expect(html).not.toContain('@slug:')
        // Custom JS cannot terminate its own script element early.
        expect(html).toContain('<\\/script')
      }
    })
  }
})

describe('content utilities', () => {
  const saas = TEMPLATES.find((t) => t.id === 'saas')!.pages[0].content
  it('walks nested slots', () => {
    const contact = TEMPLATES.find((t) => t.id === 'contact')!.pages[0].content
    const types: string[] = []
    walkItems(config, contact as never, (it) => types.push(it.type))
    expect(types).toEqual(expect.arrayContaining(['Section', 'Columns', 'Heading', 'ContactForm']))
  })
  it('collects forms with normalized fields', () => {
    const agency = TEMPLATES.find((t) => t.id === 'agency')!.pages[0].content
    const forms = collectForms(config, { root: { props: {} }, content: agency as never })
    expect(forms).toHaveLength(1)
    expect(forms[0].fields.map((f) => f.name)).toEqual(['name', 'email', 'budget', 'details'])
  })
  it('clones with fresh ids', () => {
    let n = 0
    const c = cloneWithNewIds(config, saas[0] as never, (t) => `${t}-new${++n}`)
    expect(c.props.id).toBe('Header-new1')
  })
  it('builds a sitemap that skips protected and noindex pages', () => {
    const xml = renderSitemap('https://ex.com', [
      { slug: '', isHomepage: true },
      { slug: 'secret', isHomepage: false, protection: { enabled: true, salt: '', hash: '', iterations: 1 } },
      { slug: 'hidden', isHomepage: false, seo: { noindex: true } },
      { slug: 'about', isHomepage: false },
    ])
    expect(xml).toContain('<loc>https://ex.com/</loc>')
    expect(xml).toContain('<loc>https://ex.com/about/</loc>')
    expect(xml).not.toContain('secret')
    expect(xml).not.toContain('hidden')
  })
})

describe('form rendering', () => {
  it('posts to the site form endpoint with a honeypot', () => {
    const html = renderDocument({
      config,
      website: { id: 'w', name: 'S' },
      page: { id: 'p', name: 'Home', slug: '', isHomepage: true },
      pages: [{ id: 'p', slug: '', isHomepage: true }],
      data: { root: { props: {} }, content: [{ type: 'ContactForm', props: { id: 'ContactForm-1' } }] as never },
      reusables: {},
      mode: 'publish',
    })
    expect(html).toContain('action="./_forms/ContactForm-1?page=%2F"')
    expect(html).toContain('name="_hp"')
    expect(html).toContain('id="form-ContactForm-1"')
  })
})

describe('defaults', () => {
  it('collects form fields from component defaults when a template omits them', () => {
    const forms = collectForms(config, { root: { props: {} }, content: [{ type: 'ContactForm', props: { id: 'ContactForm-x' } }] as never })
    expect(forms[0].fields.map((f) => f.name)).toEqual(['name', 'email', 'message'])
    expect(forms[0].fields.every((f) => f.required)).toBe(true)
  })
  it('materializes default props when cloning template items', () => {
    const c = cloneWithNewIds(config, { type: 'Testimonials', props: { id: 't' } } as never, () => 'Testimonials-1')
    expect(Array.isArray(c.props.items) && c.props.items.length).toBeTruthy()
  })
})

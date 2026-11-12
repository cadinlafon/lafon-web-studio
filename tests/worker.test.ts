import { describe, expect, it } from 'vitest'
import { sniff, svgProblems } from '../worker/src/assets'
import { apexOf, normalizeHostname } from '../worker/src/domains'
import { validateSite } from '../worker/src/publish'
import { encodeKey } from '../worker/src/serve'
import { buildZip } from '../worker/src/zip'

describe('upload validation', () => {
  it('sniffs real file signatures, not names', () => {
    expect(sniff(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]), 'x.jpg')?.mime).toBe('image/png')
    expect(sniff(new TextEncoder().encode('<html><script>'), 'evil.png')).toBeNull()
    expect(sniff(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), 'a.svg')?.mime).toBe('image/svg+xml')
  })
  it('rejects unsafe SVGs', () => {
    expect(svgProblems('<svg><circle r="4"/></svg>')).toEqual([])
    expect(svgProblems('<svg onload="alert(1)"></svg>')).toContain('contains event handler attributes')
    expect(svgProblems('<svg><script>x</script></svg>')).toContain('contains <script>')
    expect(svgProblems('<svg><a href="https://evil.com">x</a></svg>')).toContain('references external resources')
    expect(svgProblems('<svg><foreignObject></foreignObject></svg>').length).toBeGreaterThan(0)
  })
})

describe('domains', () => {
  it('normalizes and validates hostnames', () => {
    expect(normalizeHostname('https://WWW.LaFarm.com/path')).toBe('www.lafarm.com')
    expect(() => normalizeHostname('not a domain')).toThrow()
    expect(() => normalizeHostname('-bad.com')).toThrow()
  })
  it('finds the registrable apex', () => {
    expect(apexOf('www.lafarm.com')).toBe('lafarm.com')
    expect(apexOf('shop.example.co.uk')).toBe('example.co.uk')
  })
})

describe('publish validation', () => {
  const page = (o: object) => ({ id: 'x', name: 'P', slug: 'p', isHomepage: false, contentJson: '{}', revision: 1, websiteId: 'w', workspaceId: 'ws', ...o }) as never
  it('requires exactly one homepage and unique, unreserved slugs', () => {
    expect(validateSite({ id: 'w', slug: 'site' } as never, [page({ isHomepage: true, slug: '' })])).toEqual([])
    expect(validateSite({ id: 'w', slug: 'site' } as never, [page({})]).join()).toMatch(/No page is set as the homepage/)
    expect(validateSite({ id: 'w', slug: 'site' } as never, [page({ isHomepage: true, slug: '' }), page({ name: 'A', slug: 'api' })]).join()).toMatch(/reserved/)
    expect(validateSite({ id: 'w', slug: 'site' } as never, [page({ isHomepage: true, slug: '' }), page({ name: 'A', slug: 'a' }), page({ name: 'B', slug: 'a' })]).join()).toMatch(/both use/)
  })
})

describe('analytics keys', () => {
  it('encodes paths to field-safe keys that decode back', () => {
    const k = encodeKey('/about-us/')
    expect(k).not.toMatch(/[./-]/)
    expect(decodeURIComponent(k.replace(/~/g, '%'))).toBe('/about-us/')
  })
})

describe('zip', () => {
  it('writes a valid store-only archive', () => {
    const zip = buildZip([{ path: 'index.html', data: new TextEncoder().encode('<h1>Hi</h1>') }])
    const view = new DataView(zip.buffer)
    expect(view.getUint32(0, true)).toBe(0x04034b50)
    expect(view.getUint32(zip.length - 22, true)).toBe(0x06054b50)
    expect(view.getUint16(zip.length - 12, true)).toBe(1)
  })
})

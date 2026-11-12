import { describe, expect, it } from 'vitest'
import { createConfig } from '../src/shared/blocks'
import { cleanTrackingId, mailchimpDc, trackingErrors, trackingHead, validHookUrl } from '../src/shared/integrations'
import { renderDocument } from '../src/shared/render'

const config = createConfig()
const page = (tracking: object, mode: 'publish' | 'preview' = 'publish') =>
  renderDocument({
    config,
    website: { id: 'w', name: 'S', settings: { tracking } } as never,
    page: { id: 'p', name: 'Home', slug: '', isHomepage: true },
    pages: [{ id: 'p', slug: '', isHomepage: true }],
    data: { root: { props: {} }, content: [] } as never,
    reusables: {},
    mode,
  })

describe('tracking', () => {
  it('adds GA4, Clarity, GTM and Pixel to published pages', () => {
    const html = page({ googleAnalyticsId: 'G-ABC123XYZ9', clarityId: 'k3j9x2abcd', gtmId: 'GTM-AB12CD3', metaPixelId: '123456789012345' })
    expect(html).toContain('googletagmanager.com/gtag/js?id=G-ABC123XYZ9')
    expect(html).toContain('"k3j9x2abcd"')
    expect(html).toContain('GTM-AB12CD3')
    expect(html).toContain("fbq('init','123456789012345')")
    expect(html).toContain('ns.html?id=GTM-AB12CD3')
  })
  it('never adds tracking to previews', () => {
    expect(page({ googleAnalyticsId: 'G-ABC123XYZ9' }, 'preview')).not.toContain('gtag')
  })
  it('rejects anything that is not a plain ID', () => {
    expect(trackingHead({ googleAnalyticsId: "G-1');alert(1)//", clarityId: 'x"><script>' })).toBe('')
    expect(cleanTrackingId('googleAnalyticsId', ' g-abc123xyz9 ')).toBe('G-ABC123XYZ9')
    expect(trackingErrors({ clarityId: 'nope!' })).toHaveLength(1)
  })
})

describe('form integrations', () => {
  it('reads the Mailchimp data center from the key', () => {
    expect(mailchimpDc('example-test-key-us21')).toBe('us21')
    expect(mailchimpDc('no-dc-here!')).toBeNull()
  })
  it('only accepts the right webhook hosts', () => {
    expect(validHookUrl('slack', 'https://hooks.slack.com/services/T/B/x')).toBe(true)
    expect(validHookUrl('slack', 'https://evil.com/services/x')).toBe(false)
    expect(validHookUrl('discord', 'https://discord.com/api/webhooks/1/abc')).toBe(true)
    expect(validHookUrl('webhook', 'https://hooks.zapier.com/hooks/catch/1/abc/')).toBe(true)
    for (const bad of ['http://example.com/x', 'https://localhost/x', 'https://127.0.0.1/x', 'https://metadata.internal/x', 'https://user:pw@example.com/'])
      expect(validHookUrl('webhook', bad)).toBe(false)
  })
})

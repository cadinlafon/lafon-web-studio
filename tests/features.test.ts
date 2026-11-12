import { describe, expect, it } from 'vitest'
import { applyOps } from '../src/editor/aiApply'
import { groupItems, ungroup } from '../src/editor/tree'
import { parseAiReply, compactPage } from '../src/shared/ai'
import { cleanStrokes, createConfig, svgDataUri } from '../src/shared/blocks'
import { splitFrozen, withFrozen, type FrozenItem } from '../src/shared/frozen'
import { collectForms, renderDocument } from '../src/shared/render'

const config = createConfig()
const item = (type: string, id: string, props: Record<string, unknown> = {}) => ({ type, props: { ...(config.components as any)[type].defaultProps, ...props, id } })
const frozen = (id: string, position: 'top' | 'bottom', exclude: string[] = []): FrozenItem => ({ id, workspaceId: 'w', websiteId: 's', name: id, position, itemJson: JSON.stringify(item('Heading', `h-${id}`, { text: `TEXT-${id}` })), excludePageIds: exclude, order: id === 'nav' ? 1 : 2 })

describe('frozen items', () => {
  const data = { root: { props: {} }, content: [item('Paragraph', 'p1')] } as any
  const list = [frozen('nav', 'top'), frozen('foot', 'bottom', ['about'])]
  it('pins frozen items to the top and bottom, except on excluded pages', () => {
    expect(withFrozen(data, list, 'home').content.map((c: any) => c.props.id)).toEqual(['h-nav', 'p1', 'h-foot'])
    expect(withFrozen(data, list, 'about').content.map((c: any) => c.props.id)).toEqual(['h-nav', 'p1'])
  })
  it('splits them back out of the page before saving', () => {
    const { page, frozen: f } = splitFrozen(withFrozen(data, list, 'home'))
    expect(page.content.map((c: any) => c.props.id)).toEqual(['p1'])
    expect([...f.keys()]).toEqual(['nav', 'foot'])
    expect((f.get('nav') as any).props._frozen).toBeUndefined()
  })
  it('shows them on published pages', () => {
    const html = renderDocument({ config, website: { id: 's', name: 'S', settings: {} } as never, page: { id: 'home', name: 'Home', slug: '', isHomepage: true }, pages: [{ id: 'home', slug: '', isHomepage: true }], data: withFrozen(data, list, 'home'), reusables: {}, mode: 'publish' })
    expect(html).toContain('TEXT-nav')
    expect(html).toContain('TEXT-foot')
    expect(html.indexOf('TEXT-nav')).toBeLessThan(html.indexOf('TEXT-foot'))
    expect(html).not.toContain('On every page')
  })
})

describe('groups', () => {
  const data = { root: { props: {} }, content: [item('Heading', 'a'), item('Paragraph', 'b'), item('Button', 'c')] } as any
  it('wraps siblings into a Group in place, and ungroups', () => {
    const out = groupItems(config, data, ['c', 'b'])
    if ('error' in out) throw new Error(out.error)
    expect(out.data.content.map((c: any) => c.type)).toEqual(['Heading', 'Group'])
    expect((out.data.content[1] as any).props.items.map((c: any) => c.props.id)).toEqual(['b', 'c'])
    expect(ungroup(config, out.data, out.groupId)!.content.map((c: any) => c.props.id)).toEqual(['a', 'b', 'c'])
  })
  it('refuses items from different containers', () => {
    const nested = { root: { props: {} }, content: [item('Heading', 'a'), item('Container', 'k', { content: [item('Paragraph', 'b')] })] } as any
    expect('error' in groupItems(config, nested, ['a', 'b'])).toBe(true)
  })
})

describe('AI agent', () => {
  it('parses fenced or chatty JSON replies', () => {
    expect(parseAiReply('Sure!\n```json\n{"reply":"Done","actions":[{"op":"remove","id":"x"}]}\n```')).toEqual({ reply: 'Done', actions: [{ op: 'remove', id: 'x' }] })
    expect(parseAiReply('{"reply":"a } brace","actions":[]} trailing')?.reply).toBe('a } brace')
    expect(parseAiReply('no json here')).toBeNull()
  })
  it('applies operations with fresh ids and refuses raw code blocks', () => {
    const data = { root: { props: {} }, content: [item('Heading', 'h1', { _frozen: 'nav' }), item('Paragraph', 'p1')] } as any
    const out = applyOps(config, data, [
      { op: 'add', component: { type: 'Faq', props: { title: 'Questions' } }, after: 'p1' },
      { op: 'add', component: { type: 'CustomHtml', props: { html: '<script>x</script>' } } },
      { op: 'add', component: { type: 'Paragraph', props: { text: 'Top' } }, position: 'top' },
      { op: 'update', id: 'p1', props: { style: { base: { color: '#ff0000' } }, id: 'hacked' } },
      { op: 'theme', globalStyles: { primary: '#123456', bogus: 'x' } as any },
    ] as any)
    const types = out.data.content.map((c: any) => c.type)
    expect(types).toEqual(['Heading', 'Paragraph', 'Paragraph', 'Faq'])
    expect((out.data.content[1] as any).props.text).toBe('Top')
    expect((out.data.content[2] as any).props.id).toBe('p1')
    expect((out.data.content[2] as any).props.style.base.color).toBe('#ff0000')
    expect((out.data.content[3] as any).props.id).toMatch(/^Faq-/)
    expect(out.theme).toEqual({ primary: '#123456' })
    expect(out.skipped.join()).toContain('CustomHtml')
  })
  it('summarizes the page compactly', () => {
    const c = compactPage(config, [item('Graphic', 'g', { svg: '<svg>' + 'x'.repeat(5000) + '</svg>' })] as any)
    expect(c).toContain('[svg]')
    expect(c.length).toBeLessThan(2000)
  })
})

describe('graphics, drawings, pop-ups and custom forms', () => {
  it('renders SVG art only as inert image data', () => {
    expect(svgDataUri('<svg viewBox="0 0 1 1"><path fill="currentColor"/></svg>', '#ff0000')).toContain(encodeURIComponent('#ff0000'))
    expect(svgDataUri('<script>alert(1)</script>')).toBe('')
    expect(svgDataUri('<svg/>', 'red;}</style><script>')).not.toContain('script')
  })
  it('keeps only valid drawing strokes', () => {
    expect(cleanStrokes([{ d: 'M1 2 L3 4', c: '#000', w: 3 }, { d: 'M1 2"/><script>', c: '#000', w: 3 }, { d: 'M0 0', c: 'url(javascript:x)', w: 999 }])).toEqual([
      { d: 'M1 2 L3 4', c: '#000', w: 3, o: 1 },
      { d: 'M0 0', c: '#111111', w: 80, o: 1 },
    ])
  })
  it('publishes pop-ups hidden with their trigger, and collects custom forms', () => {
    const data = { root: { props: {} }, content: [item('Popup', 'pop', { name: 'News Letter', trigger: 'scroll', content: [item('Form', 'f1')] })] } as any
    const html = renderDocument({ config, website: { id: 's', name: 'S', settings: {} } as never, page: { id: 'home', name: 'Home', slug: '', isHomepage: true }, pages: [{ id: 'home', slug: '', isHomepage: true }], data, reusables: {}, mode: 'publish' })
    expect(html).toMatch(/class="lps-popup lps-popup-center" hidden="" role="dialog"/)
    expect(html).toContain('data-name="news-letter"')
    expect(html).toContain('data-trigger="scroll"')
    expect(html).toContain('type="radio"')
    const forms = collectForms(config, data)
    expect(forms.map((f) => f.formId)).toEqual(['f1'])
    expect(forms[0].fields.find((f) => f.name === 'budget')?.type).toBe('radio')
  })
})

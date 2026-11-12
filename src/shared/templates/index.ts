/* eslint-disable @typescript-eslint/no-explicit-any */
import type { GlobalStyles } from '../style'

export type TemplatePage = { name: string; slug: string; isHomepage?: boolean; content: { type: string; props: Record<string, any> }[] }
export type SiteTemplate = {
  id: string
  name: string
  description: string
  category: string
  accent: string
  globalStyles: Partial<GlobalStyles>
  pages: TemplatePage[]
}

let n = 0
/** Template item helper. Ids here are placeholders; they are regenerated when a site is created. */
const b = (type: string, props: Record<string, any> = {}) => ({ type, props: { id: `${type}-t${++n}`, style: {}, ...props } })
const url = (u: string) => ({ kind: 'url', url: u })
const page = (slug: string) => ({ kind: 'page', pageId: `@slug:${slug}` })

const header = (brand: string, links: [string, any][], cta?: [string, any]) =>
  b('Header', { logoText: brand, links: links.map(([label, link]) => ({ label, link })), ctaLabel: cta?.[0] ?? '', ctaLink: cta?.[1] ?? null, sticky: true, logoLink: page('') })
const footer = (brand: string, tagline: string, cols: [string, [string, any][]][] = []) =>
  b('Footer', { brand, tagline, columns: cols.map(([title, links]) => ({ title, links: links.map(([label, link]) => ({ label, link })) })), copyright: `© ${new Date().getFullYear()} ${brand}` })

export const TEMPLATES: SiteTemplate[] = [
  {
    id: 'blank',
    name: 'Blank website',
    description: 'Start from an empty page.',
    category: 'Basic',
    accent: '#71717a',
    globalStyles: {},
    pages: [{ name: 'Home', slug: '', isHomepage: true, content: [] }],
  },
  {
    id: 'portfolio',
    name: 'Personal portfolio',
    description: 'Showcase your work, story and contact details.',
    category: 'Personal',
    accent: '#0ea5e9',
    globalStyles: { primary: '#0284c7', headingFont: "Georgia, 'Times New Roman', serif" },
    pages: [
      {
        name: 'Home',
        slug: '',
        isHomepage: true,
        content: [
          header('Your Name', [['Work', url('#work')], ['About', page('about')], ['Contact', url('#contact')]]),
          b('Hero', { layout: 'split', eyebrow: 'Designer & developer', title: 'I design and build calm, useful products.', subtitle: 'Ten years helping small teams ship work they are proud of.', primaryLabel: 'See my work', primaryLink: url('#work'), secondaryLabel: 'About me', secondaryLink: page('about') }),
          b('Section', {
            anchor: 'work',
            content: [b('Heading', { text: 'Selected work', level: 'h2' }), b('Gallery', { columns: 3, aspect: '4/3', images: [{ src: '', alt: 'Project one', caption: 'Project one' }, { src: '', alt: 'Project two', caption: 'Project two' }, { src: '', alt: 'Project three', caption: 'Project three' }] })],
          }),
          b('Testimonials', { title: 'Kind words' }),
          b('ContactForm', { title: "Let's work together", anchor: 'contact' }),
          footer('Your Name', 'Available for freelance projects.'),
        ],
      },
      {
        name: 'About',
        slug: 'about',
        content: [
          header('Your Name', [['Work', page('')], ['About', page('about')]]),
          b('Section', { content: [b('Heading', { text: 'About me', level: 'h1' }), b('RichText', { content: '<p>Tell your story here — where you started, what you care about, and the kind of work you want to do next.</p>' }), b('Image', { alt: 'Portrait', aspect: '4/3' })] }),
          footer('Your Name', 'Available for freelance projects.'),
        ],
      },
    ],
  },
  {
    id: 'saas',
    name: 'SaaS landing page',
    description: 'Features, pricing, social proof and FAQ for a software product.',
    category: 'Product',
    accent: '#7c3aed',
    globalStyles: { primary: '#6d28d9' },
    pages: [
      {
        name: 'Home',
        slug: '',
        isHomepage: true,
        content: [
          header('Flowly', [['Features', url('#features')], ['Pricing', url('#pricing')], ['FAQ', url('#faq')]], ['Start free', url('#pricing')]),
          b('Hero', { eyebrow: 'Now in public beta', title: 'Automate the busywork. Keep the momentum.', subtitle: 'Flowly connects your tools and runs the repetitive steps for you — no code required.', primaryLabel: 'Start free trial', primaryLink: url('#pricing'), secondaryLabel: 'See how it works', secondaryLink: url('#features') }),
          b('Logos', {}),
          b('Features', { eyebrow: 'Why Flowly', title: 'Work that runs itself', items: [{ icon: 'zap', title: 'Instant automations', text: 'Pick a trigger, choose an action, done.' }, { icon: 'layers', title: '200+ integrations', text: 'Works with the tools you already use.' }, { icon: 'shield', title: 'Secure by default', text: 'Encryption at rest and in transit.' }, { icon: 'chart', title: 'Clear reporting', text: 'See time saved every week.' }, { icon: 'users', title: 'Built for teams', text: 'Share flows and permissions.' }, { icon: 'clock', title: 'Runs 24/7', text: 'Reliable scheduling and retries.' }] }),
          b('Stats', {}),
          b('Testimonials', {}),
          b('Pricing', {}),
          b('Section', { anchor: 'faq', content: [b('Faq', {})] }),
          b('CallToAction', { title: 'Start automating today', text: 'Free for 14 days. No credit card required.', buttonLabel: 'Create account', buttonLink: url('#pricing') }),
          footer('Flowly', 'Automation for busy teams.', [['Product', [['Features', url('#features')], ['Pricing', url('#pricing')]]], ['Company', [['Contact', url('mailto:hello@example.com')]]]]),
        ],
      },
    ],
  },
  {
    id: 'startup',
    name: 'Startup landing page',
    description: 'A bold launch page with waitlist signup.',
    category: 'Product',
    accent: '#f97316',
    globalStyles: { primary: '#ea580c', background: '#fffaf5', surface: '#fff1e6' },
    pages: [
      {
        name: 'Home',
        slug: '',
        isHomepage: true,
        content: [
          header('Northstar', [['Story', url('#story')], ['Team', url('#team')]], ['Join waitlist', url('#signup')]),
          b('Hero', { layout: 'background', eyebrow: 'Seed-funded · 2026', title: 'The operating system for local food.', subtitle: 'We help independent farms sell directly to the people who love their food.', primaryLabel: 'Join the waitlist', primaryLink: url('#signup'), secondaryLabel: '', secondaryLink: null }),
          b('Features', { anchor: 'story', title: 'Why now', subtitle: 'Three shifts make this the moment.', columns: 3, items: [{ icon: 'leaf', title: 'Demand for local', text: 'Shoppers want to know where food comes from.' }, { icon: 'truck', title: 'Better logistics', text: 'Same-day delivery is finally affordable.' }, { icon: 'smartphone', title: 'Mobile-first buyers', text: 'Ordering happens on the phone.' }] }),
          b('Stats', { items: [{ value: '1,200', label: 'Farms on waitlist' }, { value: '38', label: 'Cities' }, { value: '$2.1M', label: 'Raised' }] }),
          b('Section', { anchor: 'signup', content: [b('SignupForm', { title: 'Be first in line', subtitle: 'We are onboarding farms city by city.' })] }),
          footer('Northstar', 'Local food, simplified.'),
        ],
      },
    ],
  },
  {
    id: 'business',
    name: 'Business website',
    description: 'Multi-page site with services, about and contact pages.',
    category: 'Business',
    accent: '#0f766e',
    globalStyles: { primary: '#0f766e' },
    pages: [
      {
        name: 'Home',
        slug: '',
        isHomepage: true,
        content: [
          header('Harbor & Co.', [['Services', page('services')], ['About', page('about')], ['Contact', page('contact')]], ['Book a call', page('contact')]),
          b('Hero', { layout: 'split', eyebrow: 'Accounting & advisory', title: 'Clear numbers. Confident decisions.', subtitle: 'Bookkeeping, tax and advisory for growing local businesses.', primaryLabel: 'Book a free consult', primaryLink: page('contact'), secondaryLabel: 'Our services', secondaryLink: page('services') }),
          b('Features', { title: 'How we help', items: [{ icon: 'book', title: 'Bookkeeping', text: 'Monthly books, reconciled and on time.' }, { icon: 'card', title: 'Tax preparation', text: 'Business and personal returns, done right.' }, { icon: 'trending', title: 'Advisory', text: 'Forecasts and strategy for the year ahead.' }] }),
          b('Testimonials', {}),
          b('CallToAction', { title: 'Talk to an advisor', buttonLabel: 'Contact us', buttonLink: page('contact') }),
          footer('Harbor & Co.', 'Trusted advisors since 2004.', [['Company', [['About', page('about')], ['Contact', page('contact')]]]]),
        ],
      },
      { name: 'Services', slug: 'services', content: [header('Harbor & Co.', [['Services', page('services')], ['About', page('about')], ['Contact', page('contact')]]), b('Section', { content: [b('Heading', { text: 'Services', level: 'h1' }), b('Paragraph', { text: 'Every engagement starts with a free consultation.', muted: true })] }), b('Pricing', { title: 'Packages' }), footer('Harbor & Co.', 'Trusted advisors since 2004.')] },
      { name: 'About', slug: 'about', content: [header('Harbor & Co.', [['Services', page('services')], ['About', page('about')], ['Contact', page('contact')]]), b('Section', { content: [b('Heading', { text: 'About us', level: 'h1' }), b('RichText', { content: '<p>We are a small team of accountants who believe great advice should be clear and approachable.</p>' })] }), b('Stats', {}), footer('Harbor & Co.', 'Trusted advisors since 2004.')] },
      { name: 'Contact', slug: 'contact', content: [header('Harbor & Co.', [['Services', page('services')], ['About', page('about')], ['Contact', page('contact')]]), b('ContactForm', { title: 'Contact us' }), footer('Harbor & Co.', 'Trusted advisors since 2004.')] },
    ],
  },
  {
    id: 'product-launch',
    name: 'Product launch',
    description: 'Hero video, highlights and pre-order call to action.',
    category: 'Product',
    accent: '#111827',
    globalStyles: { primary: '#111827', primaryText: '#ffffff' },
    pages: [
      {
        name: 'Home',
        slug: '',
        isHomepage: true,
        content: [
          header('Aero', [['Highlights', url('#highlights')], ['Specs', url('#specs')]], ['Pre-order', url('#preorder')]),
          b('Hero', { eyebrow: 'Introducing Aero', title: 'Lighter than ever.', subtitle: 'The all-day backpack, reimagined with recycled materials.', primaryLabel: 'Pre-order now', primaryLink: url('#preorder'), secondaryLabel: 'Watch the film', secondaryLink: url('#film') }),
          b('Section', { anchor: 'film', content: [b('Video', { url: '', title: 'Product film' })] }),
          b('Features', { anchor: 'highlights', title: 'Highlights', items: [{ icon: 'leaf', title: 'Recycled shell', text: 'Made from 30 plastic bottles.' }, { icon: 'shield', title: 'Weatherproof', text: 'Sealed seams keep gear dry.' }, { icon: 'star', title: 'Lifetime warranty', text: 'Built to be repaired, not replaced.' }] }),
          b('Section', { anchor: 'specs', content: [b('Heading', { text: 'Tech specs', level: 'h2' }), b('List', { marker: 'check', items: [{ text: '22 L capacity' }, { text: '0.9 kg' }, { text: 'Fits 16" laptop' }] })] }),
          b('Section', { anchor: 'preorder', content: [b('CallToAction', { title: 'Ships this spring', text: 'Reserve yours with a fully refundable deposit.', buttonLabel: 'Reserve Aero' })] }),
          footer('Aero', 'Designed for the long haul.'),
        ],
      },
    ],
  },
  {
    id: 'agency',
    name: 'Agency landing page',
    description: 'Services, case studies and client logos for a studio.',
    category: 'Business',
    accent: '#db2777',
    globalStyles: { primary: '#db2777', text: '#0b0b0f' },
    pages: [
      {
        name: 'Home',
        slug: '',
        isHomepage: true,
        content: [
          header('Studio Kite', [['Services', url('#services')], ['Work', url('#work')], ['Contact', url('#contact')]], ["Let's talk", url('#contact')]),
          b('Hero', { eyebrow: 'Brand · Web · Motion', title: 'We make brands impossible to ignore.', subtitle: 'An independent studio for ambitious companies.', primaryLabel: 'Start a project', primaryLink: url('#contact'), secondaryLabel: 'View work', secondaryLink: url('#work') }),
          b('Logos', { title: 'Selected clients' }),
          b('Features', { anchor: 'services', title: 'Services', items: [{ icon: 'palette', title: 'Brand identity', text: 'Strategy, naming and visual systems.' }, { icon: 'monitor', title: 'Websites', text: 'Fast, beautiful sites that convert.' }, { icon: 'video', title: 'Motion', text: 'Launch films and product animation.' }] }),
          b('Section', { anchor: 'work', content: [b('Heading', { text: 'Recent work' }), b('Gallery', { columns: 2, aspect: '16/9', images: [{ src: '', alt: 'Case study' }, { src: '', alt: 'Case study' }, { src: '', alt: 'Case study' }, { src: '', alt: 'Case study' }] })] }),
          b('ContactForm', { title: 'Tell us about your project', anchor: 'contact', fields: [{ label: 'Name', name: 'name', type: 'text', required: true }, { label: 'Email', name: 'email', type: 'email', required: true }, { label: 'Budget', name: 'budget', type: 'select', options: 'Under $10k\n$10k–$50k\n$50k+' }, { label: 'Project details', name: 'details', type: 'textarea', required: true }] }),
          footer('Studio Kite', 'Independent creative studio.'),
        ],
      },
    ],
  },
  {
    id: 'service',
    name: 'Service business',
    description: 'Local service provider with booking-focused layout.',
    category: 'Business',
    accent: '#16a34a',
    globalStyles: { primary: '#15803d' },
    pages: [
      {
        name: 'Home',
        slug: '',
        isHomepage: true,
        content: [
          header('GreenLeaf Lawn Care', [['Services', url('#services')], ['Reviews', url('#reviews')], ['Quote', url('#quote')]], ['Call now', url('tel:+15555550123')]),
          b('Hero', { layout: 'split', eyebrow: 'Serving the valley since 2012', title: 'A greener lawn without lifting a finger.', subtitle: 'Mowing, edging, fertilizing and seasonal cleanup — on your schedule.', primaryLabel: 'Get a free quote', primaryLink: url('#quote'), secondaryLabel: 'Our services', secondaryLink: url('#services') }),
          b('Features', { anchor: 'services', title: 'Services', items: [{ icon: 'leaf', title: 'Weekly mowing', text: 'Consistent cuts and clean edges.' }, { icon: 'sun', title: 'Fertilizing', text: 'Seasonal treatments for healthy growth.' }, { icon: 'wrench', title: 'Cleanup', text: 'Spring and fall cleanup, leaf removal.' }] }),
          b('Section', { anchor: 'reviews', content: [b('Testimonials', { title: 'Neighbors love us' })] }),
          b('ContactForm', { title: 'Request a free quote', anchor: 'quote', fields: [{ label: 'Name', name: 'name', type: 'text', required: true }, { label: 'Phone', name: 'phone', type: 'tel', required: true }, { label: 'Address', name: 'address', type: 'text' }, { label: 'Service', name: 'service', type: 'select', options: 'Mowing\nFertilizing\nCleanup\nOther' }] }),
          footer('GreenLeaf Lawn Care', 'Licensed & insured.'),
        ],
      },
    ],
  },
  {
    id: 'coming-soon',
    name: 'Coming soon',
    description: 'A single centered message with email signup.',
    category: 'Basic',
    accent: '#4f46e5',
    globalStyles: { primary: '#4f46e5', background: '#0b0b12', text: '#f4f4f5', muted: '#a1a1aa', surface: '#16161f', border: '#27272a' },
    pages: [
      {
        name: 'Home',
        slug: '',
        isHomepage: true,
        content: [
          b('Section', { style: { base: { minHeight: '100vh', padding: '120px 24px' } }, content: [b('Heading', { text: 'Something new is coming.', level: 'h1', style: { base: { textAlign: 'center' } } }), b('Paragraph', { text: "We're putting the finishing touches on it. Leave your email and we'll tell you first.", muted: true, style: { base: { textAlign: 'center' } } }), b('SignupForm', { title: '', subtitle: '', submitLabel: 'Notify me', style: { base: { padding: '24px 0' } } }), b('SocialLinks', { align: 'center' })] }),
        ],
      },
    ],
  },
  {
    id: 'contact',
    name: 'Contact page',
    description: 'A focused contact page with form and details.',
    category: 'Basic',
    accent: '#0891b2',
    globalStyles: { primary: '#0e7490' },
    pages: [
      {
        name: 'Contact',
        slug: '',
        isHomepage: true,
        content: [
          b('Section', {
            content: [
              b('Columns', {
                count: '2',
                col1: [b('Heading', { text: 'Contact us', level: 'h1' }), b('Paragraph', { text: 'Questions, ideas or partnerships — we would love to hear from you.', muted: true }), b('List', { marker: 'none', items: [{ text: 'hello@example.com' }, { text: '+1 (555) 555-0123' }, { text: '123 Main Street, Springfield' }] }), b('SocialLinks', {})],
                col2: [b('ContactForm', { title: '', subtitle: '', style: { base: { padding: '0' } } })],
              }),
            ],
          }),
        ],
      },
    ],
  },
  {
    id: 'one-page',
    name: 'Simple one-page website',
    description: 'Hero, about, services and contact on one page.',
    category: 'Basic',
    accent: '#a16207',
    globalStyles: { primary: '#a16207', headingFont: "Georgia, 'Times New Roman', serif" },
    pages: [
      {
        name: 'Home',
        slug: '',
        isHomepage: true,
        content: [
          header('Maple Bakery', [['About', url('#about')], ['Menu', url('#menu')], ['Visit', url('#visit')]]),
          b('Hero', { title: 'Fresh bread, every morning.', subtitle: 'A neighborhood bakery baking by hand since 1998.', primaryLabel: 'See the menu', primaryLink: url('#menu'), secondaryLabel: 'Visit us', secondaryLink: url('#visit'), eyebrow: '' }),
          b('Section', { anchor: 'about', content: [b('Columns', { count: '2', col1: [b('Image', { alt: 'Our bakery', aspect: '4/3' })], col2: [b('Heading', { text: 'Our story' }), b('Paragraph', { text: 'Three generations, one oven, and a lot of flour.' })] })] }),
          b('Section', { anchor: 'menu', content: [b('Heading', { text: 'Menu', style: { base: { textAlign: 'center' } } }), b('Pricing', { title: '', subtitle: '', plans: [{ name: 'Sourdough', price: '$8', period: '', features: 'Naturally leavened\n24-hour ferment', ctaLabel: '' }, { name: 'Croissant', price: '$4', period: '', features: 'Butter laminated\nBaked hourly', ctaLabel: '', highlighted: true }, { name: 'Seasonal tart', price: '$6', period: '', features: 'Local fruit\nChanges weekly', ctaLabel: '' }] })] }),
          b('Section', { anchor: 'visit', content: [b('Heading', { text: 'Visit us' }), b('Paragraph', { text: '123 Main Street · Open Tue–Sun, 7am–2pm' })] }),
          footer('Maple Bakery', 'Baked by hand.'),
        ],
      },
    ],
  },
]

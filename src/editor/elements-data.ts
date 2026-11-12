/** Built-in vector elements for the Elements panel. Shapes use currentColor so the Color field recolors them. */

export type Element = { name: string; svg: string; color?: string; size?: number; tags?: string }

const svg = (body: string, vb = '0 0 100 100') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${body}</svg>`
const fill = (d: string) => svg(`<path fill="currentColor" d="${d}"/>`)
const stroke = (inner: string, w = 6, vb = '0 0 200 40', extra = '') => svg(`<g fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${extra}>${inner}</g>`, vb)

function polygon(n: number, r = 48, rot = -90) {
  const pts = Array.from({ length: n }, (_, i) => {
    const a = ((rot + (360 / n) * i) * Math.PI) / 180
    return `${(50 + r * Math.cos(a)).toFixed(2)},${(50 + r * Math.sin(a)).toFixed(2)}`
  })
  return svg(`<polygon fill="currentColor" points="${pts.join(' ')}"/>`)
}
function star(n: number, inner: number, r = 48) {
  const pts = Array.from({ length: n * 2 }, (_, i) => {
    const rr = i % 2 ? r * inner : r
    const a = ((-90 + (180 / n) * i) * Math.PI) / 180
    return `${(50 + rr * Math.cos(a)).toFixed(2)},${(50 + rr * Math.sin(a)).toFixed(2)}`
  })
  return svg(`<polygon fill="currentColor" points="${pts.join(' ')}"/>`)
}

export const SHAPES: Element[] = [
  { name: 'Square', svg: svg('<rect width="100" height="100" fill="currentColor"/>'), tags: 'rectangle box' },
  { name: 'Rounded square', svg: svg('<rect width="100" height="100" rx="18" fill="currentColor"/>'), tags: 'rectangle card' },
  { name: 'Rectangle', svg: svg('<rect width="160" height="100" fill="currentColor"/>', '0 0 160 100'), size: 200 },
  { name: 'Pill', svg: svg('<rect width="200" height="80" rx="40" fill="currentColor"/>', '0 0 200 80'), size: 200, tags: 'button capsule' },
  { name: 'Circle', svg: svg('<circle cx="50" cy="50" r="50" fill="currentColor"/>'), tags: 'round dot' },
  { name: 'Ellipse', svg: svg('<ellipse cx="80" cy="50" rx="80" ry="50" fill="currentColor"/>', '0 0 160 100'), size: 200, tags: 'oval' },
  { name: 'Ring', svg: svg('<circle cx="50" cy="50" r="42" fill="none" stroke="currentColor" stroke-width="12"/>'), tags: 'outline circle' },
  { name: 'Square outline', svg: svg('<rect x="5" y="5" width="90" height="90" rx="6" fill="none" stroke="currentColor" stroke-width="8"/>'), tags: 'frame border' },
  { name: 'Half circle', svg: svg('<path fill="currentColor" d="M0 100A50 50 0 0 1 100 100Z"/>', '0 50 100 50'), tags: 'semicircle' },
  { name: 'Quarter circle', svg: fill('M0 0A100 100 0 0 1 100 100H0Z') },
  { name: 'Triangle', svg: fill('M50 4 97 96H3Z') },
  { name: 'Right triangle', svg: fill('M0 0 100 100H0Z') },
  { name: 'Diamond', svg: fill('M50 0 100 50 50 100 0 50Z'), tags: 'rhombus' },
  { name: 'Parallelogram', svg: fill('M25 10H100L75 90H0Z') },
  { name: 'Trapezoid', svg: fill('M20 15H80L100 85H0Z') },
  { name: 'Pentagon', svg: polygon(5) },
  { name: 'Hexagon', svg: polygon(6, 48, 0) },
  { name: 'Octagon', svg: polygon(8, 48, 22.5) },
  { name: 'Star', svg: star(5, 0.45) },
  { name: 'Star (6 point)', svg: star(6, 0.55) },
  { name: 'Starburst', svg: star(12, 0.78), tags: 'badge seal sale' },
  { name: 'Sparkle', svg: fill('M50 0C54 34 66 46 100 50 66 54 54 66 50 100 46 66 34 54 0 50 34 46 46 34 50 0Z'), tags: 'twinkle shine' },
  { name: 'Heart', svg: fill('M50 92 8 50C-6 34 4 8 26 8c11 0 19 7 24 15C55 15 63 8 74 8c22 0 32 26 18 42Z'), tags: 'love' },
  { name: 'Plus', svg: fill('M38 0h24v38h38v24H62v38H38V62H0V38h38Z'), tags: 'cross add' },
  { name: 'Arrow', svg: fill('M0 38h60V14l40 36-40 36V62H0Z'), tags: 'right next' },
  { name: 'Chevron', svg: fill('M0 0h50l50 50-50 50H0l50-50Z'), tags: 'arrow tag' },
  { name: 'Speech bubble', svg: fill('M12 6h76a12 12 0 0 1 12 12v46a12 12 0 0 1-12 12H40L18 96V76h-6A12 12 0 0 1 0 64V18A12 12 0 0 1 12 6Z'), tags: 'chat message quote' },
  { name: 'Cloud', svg: fill('M26 82a22 22 0 0 1-3-44A30 30 0 0 1 80 34a24 24 0 0 1-2 48Z') },
  { name: 'Drop', svg: fill('M50 0C50 0 14 44 14 64a36 36 0 0 0 72 0C86 44 50 0 50 0Z'), tags: 'water' },
  { name: 'Moon', svg: fill('M62 2A48 48 0 1 0 98 62 38 38 0 0 1 62 2Z'), tags: 'night crescent' },
  { name: 'Lightning', svg: fill('M58 0 10 58h32L32 100 90 38H56Z'), tags: 'bolt energy' },
  { name: 'Shield', svg: fill('M50 0 92 14v34c0 26-18 44-42 52C26 92 8 74 8 48V14Z'), tags: 'security badge' },
  { name: 'Ribbon', svg: fill('M0 20h100L86 50l14 30H0l14-30Z'), tags: 'banner label' },
  { name: 'Blob 1', svg: fill('M79 18c13 13 19 33 12 50S63 97 44 97 9 86 4 66 6 23 24 10 66 5 79 18Z'), tags: 'organic' },
  { name: 'Blob 2', svg: fill('M83 25c11 16 14 40 2 56S47 101 29 93 0 64 3 43 22 5 43 2s29 7 40 23Z'), tags: 'organic' },
  { name: 'Blob 3', svg: fill('M71 9c17 8 29 27 26 45s-18 37-37 42S17 92 8 76-2 38 9 23 54 1 71 9Z'), tags: 'organic' },
  { name: 'Arch', svg: fill('M0 100V50a50 50 0 0 1 100 0v50Z'), tags: 'window door' },
  { name: 'Frame (circle)', svg: svg('<circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="6 6"/>'), tags: 'dashed outline' },
]

export const LINES: Element[] = [
  { name: 'Line', svg: stroke('<path d="M4 20H196"/>'), size: 300 },
  { name: 'Thick line', svg: stroke('<path d="M6 20H194"/>', 12), size: 300 },
  { name: 'Dashed line', svg: stroke('<path d="M4 20H196"/>', 6, '0 0 200 40', ' stroke-dasharray="14 12"'), size: 300 },
  { name: 'Dotted line', svg: stroke('<path d="M4 20H196"/>', 8, '0 0 200 40', ' stroke-dasharray="0.1 16"'), size: 300 },
  { name: 'Arrow line', svg: stroke('<path d="M4 20H190M172 6l18 14-18 14"/>'), size: 300 },
  { name: 'Double arrow', svg: stroke('<path d="M10 20H190M28 6 10 20l18 14M172 6l18 14-18 14"/>'), size: 300 },
  { name: 'Curved arrow', svg: stroke('<path d="M10 70C40 10 140 10 170 50M150 46l22 6 2-22"/>', 6, '0 0 200 90'), size: 220 },
  { name: 'Loop arrow', svg: stroke('<path d="M8 70C40 70 50 20 80 22s24 40 0 42-20-40 30-40 60 30 74 46M170 54l14 16-20 4"/>', 5, '0 0 200 90'), size: 240, tags: 'hand drawn' },
  { name: 'Squiggle', svg: stroke('<path d="M6 20c12-16 24 16 36 0s24 16 36 0 24 16 36 0 24 16 36 0 24 16 36 0"/>'), size: 300, tags: 'wave' },
  { name: 'Zigzag', svg: stroke('<path d="M4 30 20 10l16 20 16-20 16 20 16-20 16 20 16-20 16 20 16-20 16 20 16-20 16 20"/>'), size: 300 },
  { name: 'Underline swoosh', svg: stroke('<path d="M6 28C60 8 140 6 194 22"/>', 8), size: 300, tags: 'brush highlight' },
  { name: 'Circle scribble', svg: stroke('<path d="M170 22C150 4 50 2 22 20S20 70 100 70s88-30 64-50C140 0 60 8 40 14"/>', 4, '0 0 200 80'), size: 260, tags: 'hand drawn highlight' },
  { name: 'Wave divider', svg: svg('<path fill="currentColor" d="M0 40C150 0 250 80 400 40S650 0 800 40V100H0Z"/>', '0 0 800 100'), size: 1200, tags: 'section divider' },
  { name: 'Slant divider', svg: svg('<path fill="currentColor" d="M0 100 800 0V100Z"/>', '0 0 800 100'), size: 1200, tags: 'section divider angle' },
  { name: 'Curve divider', svg: svg('<path fill="currentColor" d="M0 100Q400 -40 800 100Z"/>', '0 0 800 100'), size: 1200, tags: 'section divider' },
  { name: 'Torn edge', svg: svg('<path fill="currentColor" d="M0 30 40 20 80 34 120 18 160 30 200 16 240 32 280 20 320 34 360 18 400 30 440 20 480 34 520 16 560 30 600 22 640 34 680 18 720 30 760 20 800 30V60H0Z"/>', '0 0 800 60'), size: 1200, tags: 'paper divider' },
]

const grad = (id: string, a: string, b: string, shape: string, angle = 45) =>
  svg(`<defs><linearGradient id="${id}" gradientTransform="rotate(${angle} .5 .5)"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>${shape.replace(/currentColor/g, `url(#${id})`)}`)
const radial = (id: string, a: string, b: string) => svg(`<defs><radialGradient id="${id}"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}" stop-opacity="0"/></radialGradient></defs><circle cx="50" cy="50" r="50" fill="url(#${id})"/>`)

export const GRADIENTS: Element[] = [
  { name: 'Sunset square', svg: grad('g1', '#f97316', '#db2777', '<rect width="100" height="100" rx="14" fill="currentColor"/>') },
  { name: 'Ocean circle', svg: grad('g2', '#06b6d4', '#4f46e5', '<circle cx="50" cy="50" r="50" fill="currentColor"/>') },
  { name: 'Lime blob', svg: grad('g3', '#a3e635', '#059669', '<path fill="currentColor" d="M79 18c13 13 19 33 12 50S63 97 44 97 9 86 4 66 6 23 24 10 66 5 79 18Z"/>') },
  { name: 'Grape blob', svg: grad('g4', '#c084fc', '#6d28d9', '<path fill="currentColor" d="M83 25c11 16 14 40 2 56S47 101 29 93 0 64 3 43 22 5 43 2s29 7 40 23Z"/>') },
  { name: 'Peach pill', svg: grad('g5', '#fdba74', '#fb7185', '<rect width="200" height="80" rx="40" fill="currentColor"/>', 0).replace('0 0 100 100', '0 0 200 80'), size: 200 },
  { name: 'Night arch', svg: grad('g6', '#1e3a8a', '#0f172a', '<path fill="currentColor" d="M0 100V50a50 50 0 0 1 100 0v50Z"/>', 90) },
  { name: 'Gold star', svg: grad('g7', '#fde047', '#f59e0b', star(5, 0.45).replace(/<svg[^>]*>|<\/svg>/g, '')) },
  { name: 'Mint sparkle', svg: grad('g8', '#5eead4', '#0ea5e9', '<path fill="currentColor" d="M50 0C54 34 66 46 100 50 66 54 54 66 50 100 46 66 34 54 0 50 34 46 46 34 50 0Z"/>') },
  { name: 'Purple glow', svg: radial('r1', '#a855f7', '#a855f7'), size: 240, tags: 'blur light' },
  { name: 'Pink glow', svg: radial('r2', '#f472b6', '#f472b6'), size: 240, tags: 'blur light' },
  { name: 'Blue glow', svg: radial('r3', '#38bdf8', '#38bdf8'), size: 240, tags: 'blur light' },
  { name: 'Aurora wave', svg: grad('g9', '#22d3ee', '#a855f7', '<path fill="currentColor" d="M0 40C150 0 250 80 400 40S650 0 800 40V100H0Z"/>', 0).replace('0 0 100 100', '0 0 800 100'), size: 1200, tags: 'divider' },
]

export const PALETTE = ['#111827', '#ffffff', '#ef4444', '#f97316', '#f59e0b', '#eab308', '#22c55e', '#10b981', '#06b6d4', '#3b82f6', '#6366f1', '#8b5cf6', '#ec4899', '#78716c']

/** Iconify icon sets shown in the Icons tab filters. */
export const ICON_SETS: { label: string; prefixes: string; color?: boolean; starter: string }[] = [
  { label: 'All icons', prefixes: '', starter: 'star' },
  { label: 'Outline', prefixes: 'lucide,tabler,ph,iconoir,mingcute,solar', starter: 'arrow' },
  { label: 'Filled', prefixes: 'mdi,material-symbols,fa6-solid,ri,bxs', starter: 'home' },
  { label: 'Color', prefixes: 'flat-color-icons,fluent-color,vscode-icons,skill-icons', color: true, starter: 'calendar' },
  { label: 'Emoji', prefixes: 'fluent-emoji-flat,noto,twemoji', color: true, starter: 'smile' },
  { label: 'Logos', prefixes: 'logos,simple-icons', starter: 'google' },
  { label: 'Flags', prefixes: 'flag,circle-flags', color: true, starter: 'united' },
  { label: 'Weather', prefixes: 'meteocons,wi', color: true, starter: 'sun' },
]

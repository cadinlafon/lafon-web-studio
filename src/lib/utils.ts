import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { customAlphabet } from 'nanoid'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

const alphabet = '0123456789abcdefghijklmnopqrstuvwxyz'
export const shortId = customAlphabet(alphabet, 12)
export const puckId = (type: string) => `${type}-${customAlphabet(alphabet, 10)()}`

export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9/]+/g, '-')
    .replace(/\/+/g, '/')
    .replace(/(^[-/]+|[-/]+$)/g, '')
    .replace(/-+/g, '-')
    .slice(0, 80)
}

export const RESERVED_SLUGS = ['_forms', '_lps', 'media', 'api', 'sitemap.xml', 'robots.txt', '404', '_preview']

export function toDate(v: unknown): Date | null {
  if (!v) return null
  if (v instanceof Date) return v
  if (typeof v === 'object' && v && 'toDate' in v && typeof (v as { toDate: unknown }).toDate === 'function') return (v as { toDate: () => Date }).toDate()
  if (typeof v === 'number' || typeof v === 'string') return new Date(v)
  return null
}

export function timeAgo(v: unknown): string {
  const d = toDate(v)
  if (!d) return '—'
  const s = Math.round((Date.now() - d.getTime()) / 1000)
  if (s < 45) return 'just now'
  const m = Math.round(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.round(m / 60)
  if (h < 24) return `${h}h ago`
  const days = Math.round(h / 24)
  if (days < 30) return `${days}d ago`
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message.replace(/^Firebase: /, '').replace(/\s*\(auth\/[^)]+\)\.?$/, '')
  return String(e)
}

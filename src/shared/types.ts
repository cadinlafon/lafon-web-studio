import type { TrackingSettings } from './integrations'
import type { GlobalStyles } from './style'

export type Role = 'owner' | 'admin' | 'editor' | 'viewer'
export const ROLE_RANK: Record<Role, number> = { viewer: 0, editor: 1, admin: 2, owner: 3 }
export function hasRole(role: Role | null | undefined, min: Role): boolean {
  return !!role && ROLE_RANK[role] >= ROLE_RANK[min]
}

export type WebsiteStatus = 'draft' | 'published' | 'publishing' | 'failed' | 'archived'

/** A link target inside a website: either another page of the site or a URL. */
export type LinkValue = { kind: 'page'; pageId: string; anchor?: string } | { kind: 'url'; url: string; newTab?: boolean }

export type SeoSettings = {
  title?: string
  description?: string
  canonicalUrl?: string
  ogTitle?: string
  ogDescription?: string
  ogImage?: string
  noindex?: boolean
}

export type Redirect = { from: string; to: string; status: 301 | 302 }

export type WebsiteSettings = {
  favicon?: string
  language?: string
  customCss?: string
  customHeadHtml?: string
  customBodyHtml?: string
  customJs?: string
  robotsTxt?: string
  redirects?: Redirect[]
  notFoundPageId?: string | null
  analyticsEnabled?: boolean
  /** Google Analytics, Microsoft Clarity, Tag Manager and Meta Pixel IDs (added to published pages only). */
  tracking?: TrackingSettings
}

export type Website = {
  id: string
  workspaceId: string
  name: string
  slug: string
  description?: string
  status: WebsiteStatus
  primaryDomainId?: string | null
  primaryHostname?: string | null
  globalStyles?: Partial<GlobalStyles>
  seoDefaults?: SeoSettings
  settings?: WebsiteSettings
  homePageId?: string | null
  pageOrder?: string[]
  currentDeploymentId?: string | null
  publishedUrl?: string | null
  lastPublishError?: string | null
  createdAt?: unknown
  updatedAt?: unknown
  publishedAt?: unknown
  createdBy?: string
}

export type PageProtection = { enabled: boolean; salt: string; hash: string; iterations: number } | null

export type Page = {
  id: string
  websiteId: string
  workspaceId: string
  name: string
  slug: string
  isHomepage: boolean
  /** Serialized Puck `Data` JSON. Stored as a string to avoid Firestore nested-array limits. */
  contentJson: string
  revision: number
  seo?: SeoSettings
  protection?: PageProtection
  order?: number
  createdAt?: unknown
  updatedAt?: unknown
  updatedBy?: string
  publishedVersion?: number | null
}

export type PageVersion = {
  id: string
  pageId: string
  websiteId: string
  workspaceId: string
  versionNumber: number
  contentJson: string
  label?: string
  createdAt?: unknown
  createdBy?: string
}

export type Domain = {
  id: string
  workspaceId: string
  websiteId: string | null
  hostname: string
  apexDomain: string
  registrar: string
  dnsProvider: 'cloudflare' | 'external' | 'unknown'
  method: 'cloudflare-zone' | 'saas-cname'
  verificationStatus: 'pending' | 'awaiting-nameservers' | 'verified' | 'failed'
  sslStatus: 'pending' | 'active' | 'failed' | 'unknown'
  connectionStatus: 'not-connected' | 'connecting' | 'connected' | 'error'
  isPrimary: boolean
  cloudflareZoneId?: string | null
  cloudflareNameservers?: string[]
  lastCheckedAt?: unknown
  lastError?: string | null
  createdAt?: unknown
  verifiedAt?: unknown
  /** CNAME mode: the user typed the root domain, so send it to this (www) hostname with registrar forwarding. */
  forwardApex?: boolean
  /** CNAME mode: whether the www record points at us yet ('ok'), points elsewhere ('wrong') or doesn't exist ('missing'). */
  dnsStatus?: 'ok' | 'wrong' | 'missing'
  /** CNAME mode: does the root domain redirect to this hostname yet. */
  apexForwardStatus?: 'ok' | 'missing' | 'unknown'
  /** Where the domain's DNS is managed (id from shared/dnsProviders), used to pick the right how-to guide. */
  dnsProviderId?: string
  dnsHostName?: string
}

export type AssetCategory = 'image' | 'video' | 'font' | 'document' | 'other'
export type Asset = {
  id: string
  workspaceId: string
  websiteId: string | null
  filename: string
  name: string
  storageKey: string
  url: string
  variants?: { width: number; url: string; storageKey: string }[]
  fileType: string
  category: AssetCategory
  fileSize: number
  dimensions?: { width: number; height: number } | null
  createdAt?: unknown
  createdBy?: string
}

export type ReusableComponent = {
  id: string
  workspaceId: string
  name: string
  /** Serialized single Puck ComponentData item (with nested slots). */
  contentJson: string
  createdAt?: unknown
  updatedAt?: unknown
}

export type PublishingJob = {
  id: string
  websiteId: string
  workspaceId: string
  status: 'queued' | 'building' | 'deploying' | 'succeeded' | 'failed'
  deploymentId: string
  version: number
  fileCount?: number
  startedAt?: unknown
  completedAt?: unknown
  errorMessage?: string | null
  deploymentUrl?: string | null
  startedBy?: string
  isRollback?: boolean
}

export type FormFieldDef = {
  name: string
  label: string
  type: 'text' | 'email' | 'tel' | 'textarea' | 'select' | 'checkbox' | 'number' | 'url' | 'radio' | 'date' | 'time'
  required?: boolean
  placeholder?: string
  options?: string
  /** Custom forms: half-width field and helper text. */
  half?: boolean
  help?: string
}

export type FormSubmission = {
  id: string
  formId: string
  websiteId: string
  workspaceId: string
  pagePath: string
  data: Record<string, string | boolean>
  submittedAt?: unknown
  status: 'new' | 'read' | 'archived' | 'spam'
}

export type Invitation = {
  id: string
  workspaceId: string
  workspaceName: string
  email: string
  role: Exclude<Role, 'owner'>
  invitedBy: string
  invitedByName?: string
  status: 'pending' | 'accepted' | 'revoked'
  createdAt?: unknown
}

export type WorkspaceMember = {
  id: string
  workspaceId: string
  userId: string
  email: string
  displayName?: string
  role: Role
  invitedAt?: unknown
  acceptedAt?: unknown
}

export type Workspace = {
  id: string
  name: string
  ownerId: string
  createdAt?: unknown
  settings?: Record<string, unknown>
}

/** Context passed to every block through Puck `metadata`. Identical shape in the editor and the publisher. */
export type BlockContext = {
  mode: 'edit' | 'publish' | 'preview'
  websiteId: string
  /** Resolve a LinkValue (or legacy string) to an href relative to the current page. */
  resolveLink: (link: LinkValue | string | undefined | null) => string
  /** Pre-fetched reusable components keyed by id. */
  reusables: Record<string, { name: string; item: unknown } | undefined>
  /** Where forms post to (published sites only). */
  formAction: (formId: string) => string
  /** Render a nested Puck item (used by linked reusable components). Injected by the renderer. */
  renderItem?: (item: unknown) => unknown
  /** Editor only: components collapsed to a slim bar on the canvas. */
  isCollapsed?: (id: string) => boolean
  toggleCollapsed?: (id: string) => void
  /** Editor only: ref callback that makes an element inside a component clickable on the canvas. */
  interactive?: (el: HTMLElement | null) => void | (() => void)
  /** Editor only: update a component's props from inside the canvas (drawings). */
  updateProps?: (id: string, patch: Record<string, unknown>) => void
  /** Editor only: the active drawing tool, when the Draw panel is open. */
  drawTool?: { tool: 'pen' | 'marker' | 'highlighter' | 'eraser'; color: string; size: number } | null
}

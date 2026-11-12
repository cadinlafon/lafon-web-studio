import {
  collection, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, runTransaction, serverTimestamp, setDoc,
  updateDoc, where, writeBatch, type DocumentData,
} from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { puckId, shortId, slugify } from '@/lib/utils'
import { createConfig } from '@/shared/blocks'
import { cloneWithNewIds, parseContent, type PuckItem } from '@/shared/render'
import { TEMPLATES } from '@/shared/templates'
import type { FrozenItem } from '@/shared/frozen'
import type { Page, PageVersion, Website } from '@/shared/types'

const headlessConfig = createConfig()

function withId<T>(d: { id: string; data: () => DocumentData }): T {
  return { id: d.id, ...(d.data() as object) } as T
}

/* -------------------------------------------------------------- websites */

export function subscribeWebsites(workspaceId: string, cb: (sites: Website[]) => void, onError?: (e: Error) => void) {
  return onSnapshot(
    query(collection(db, 'websites'), where('workspaceId', '==', workspaceId)),
    (snap) => cb(snap.docs.map((d) => withId<Website>(d)).sort((a, b) => ts(b.updatedAt) - ts(a.updatedAt))),
    onError,
  )
}

export function subscribeWebsite(id: string, cb: (site: Website | null) => void) {
  return onSnapshot(doc(db, 'websites', id), (d) => cb(d.exists() ? withId<Website>(d) : null), () => cb(null))
}

function ts(v: unknown): number {
  if (v && typeof v === 'object' && 'toMillis' in v) return (v as { toMillis: () => number }).toMillis()
  return 0
}

async function uniqueSiteSlug(workspaceId: string, base: string): Promise<string> {
  const root = slugify(base).replace(/\//g, '-') || 'site'
  const snap = await getDocs(query(collection(db, 'websites'), where('workspaceId', '==', workspaceId)))
  const taken = new Set(snap.docs.map((d) => d.data().slug))
  let slug = root
  let i = 2
  while (taken.has(slug)) slug = `${root}-${i++}`
  return slug
}

type PageSeed = { name: string; slug: string; isHomepage?: boolean; content: PuckItem[] }

/** Materialize template pages: fresh component ids and resolved page links. */
function instantiatePages(seeds: PageSeed[]): { id: string; seed: PageSeed; contentJson: string }[] {
  const ids = seeds.map(() => shortId())
  const bySlug = new Map(seeds.map((s, i) => [s.isHomepage ? '' : s.slug, ids[i]]))
  return seeds.map((seed, i) => {
    const items = seed.content.map((it) => cloneWithNewIds(headlessConfig, it, puckId))
    const json = JSON.stringify({ root: { props: {} }, content: items, zones: {} }).replace(/"@slug:([a-z0-9/-]*)"/g, (_m, slug) => JSON.stringify(bySlug.get(slug) ?? ids[0]))
    return { id: ids[i], seed, contentJson: json }
  })
}

export async function createWebsite(opts: { workspaceId: string; uid: string; name: string; description?: string; templateId?: string; customTemplate?: { globalStyles?: object; pages: PageSeed[] } }) {
  const tpl = opts.customTemplate || TEMPLATES.find((t) => t.id === (opts.templateId || 'blank')) || TEMPLATES[0]
  const id = shortId()
  const slug = await uniqueSiteSlug(opts.workspaceId, opts.name)
  const pages = instantiatePages(tpl.pages)
  const home = pages.find((p) => p.seed.isHomepage) || pages[0]
  const batch = writeBatch(db)
  batch.set(doc(db, 'websites', id), {
    workspaceId: opts.workspaceId,
    name: opts.name.trim(),
    slug,
    description: opts.description || '',
    status: 'draft',
    primaryDomainId: null,
    primaryHostname: null,
    globalStyles: tpl.globalStyles || {},
    seoDefaults: { title: opts.name.trim(), description: opts.description || '' },
    settings: { language: 'en', analyticsEnabled: true, redirects: [], notFoundPageId: null },
    homePageId: home.id,
    pageOrder: pages.map((p) => p.id),
    currentDeploymentId: null,
    publishedUrl: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    publishedAt: null,
    createdBy: opts.uid,
  })
  pages.forEach((p, i) => {
    batch.set(doc(db, 'pages', p.id), {
      websiteId: id,
      workspaceId: opts.workspaceId,
      name: p.seed.name,
      slug: p.seed.isHomepage ? '' : p.seed.slug,
      isHomepage: p === home,
      contentJson: p.contentJson,
      revision: 1,
      seo: {},
      protection: null,
      order: i,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: opts.uid,
      publishedVersion: null,
    })
  })
  await batch.commit()
  return id
}

export async function updateWebsite(id: string, patch: Partial<Website>) {
  const { id: _omit, ...rest } = patch as Website
  void _omit
  await updateDoc(doc(db, 'websites', id), { ...rest, updatedAt: serverTimestamp() } as DocumentData)
}

export async function duplicateWebsite(site: Website, uid: string) {
  const pages = await listPages(site.workspaceId, site.id)
  const id = shortId()
  const slug = await uniqueSiteSlug(site.workspaceId, `${site.slug}-copy`)
  const idMap = new Map(pages.map((p) => [p.id, shortId()]))
  const batch = writeBatch(db)
  batch.set(doc(db, 'websites', id), {
    workspaceId: site.workspaceId,
    name: `${site.name} (copy)`,
    slug,
    description: site.description || '',
    status: 'draft',
    primaryDomainId: null,
    primaryHostname: null,
    globalStyles: site.globalStyles || {},
    seoDefaults: site.seoDefaults || {},
    settings: { ...(site.settings || {}), notFoundPageId: site.settings?.notFoundPageId ? idMap.get(site.settings.notFoundPageId) ?? null : null },
    homePageId: site.homePageId ? idMap.get(site.homePageId) ?? null : null,
    pageOrder: (site.pageOrder || pages.map((p) => p.id)).map((pid) => idMap.get(pid)).filter(Boolean),
    currentDeploymentId: null,
    publishedUrl: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    publishedAt: null,
    createdBy: uid,
  })
  for (const p of pages) {
    let json = p.contentJson
    // Re-point internal page links to the duplicated pages.
    for (const [oldId, newId] of idMap) json = json.split(`"pageId":"${oldId}"`).join(`"pageId":"${newId}"`)
    batch.set(doc(db, 'pages', idMap.get(p.id)!), {
      websiteId: id,
      workspaceId: site.workspaceId,
      name: p.name,
      slug: p.slug,
      isHomepage: p.isHomepage,
      contentJson: json,
      revision: 1,
      seo: p.seo || {},
      protection: p.protection || null,
      order: p.order ?? 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
      publishedVersion: null,
    })
  }
  await batch.commit()
  return id
}

/** Deletes the website's Firestore data. Published files must be removed via the API first (see unpublish). */
export async function deleteWebsiteData(site: Website) {
  const pages = await listPages(site.workspaceId, site.id)
  const versions = await getDocs(query(collection(db, 'pageVersions'), where('workspaceId', '==', site.workspaceId), where('websiteId', '==', site.id)))
  const frozen = await getDocs(query(collection(db, 'frozenItems'), where('workspaceId', '==', site.workspaceId), where('websiteId', '==', site.id)))
  const refs = [...pages.map((p) => doc(db, 'pages', p.id)), ...versions.docs.map((d) => d.ref), ...frozen.docs.map((d) => d.ref), doc(db, 'websites', site.id)]
  for (let i = 0; i < refs.length; i += 400) {
    const batch = writeBatch(db)
    refs.slice(i, i + 400).forEach((r) => batch.delete(r))
    await batch.commit()
  }
}

/* -------------------------------------------------------------- pages */

export async function listPages(workspaceId: string, websiteId: string): Promise<Page[]> {
  const snap = await getDocs(query(collection(db, 'pages'), where('workspaceId', '==', workspaceId), where('websiteId', '==', websiteId)))
  return snap.docs.map((d) => withId<Page>(d))
}

export function sortPages(pages: Page[], order?: string[]): Page[] {
  const idx = new Map((order || []).map((id, i) => [id, i]))
  return [...pages].sort((a, b) => {
    if (a.isHomepage !== b.isHomepage) return a.isHomepage ? -1 : 1
    return (idx.get(a.id) ?? 1000 + (a.order ?? 0)) - (idx.get(b.id) ?? 1000 + (b.order ?? 0))
  })
}

export function subscribePages(workspaceId: string, websiteId: string, cb: (pages: Page[]) => void) {
  return onSnapshot(query(collection(db, 'pages'), where('workspaceId', '==', workspaceId), where('websiteId', '==', websiteId)), (snap) => cb(snap.docs.map((d) => withId<Page>(d))))
}

export async function getPage(id: string): Promise<Page | null> {
  const d = await getDoc(doc(db, 'pages', id))
  return d.exists() ? withId<Page>(d) : null
}

export function validatePageSlug(slug: string, pages: Page[], selfId?: string): string | null {
  const s = slugify(slug)
  if (!s) return 'Enter a URL slug (e.g. about)'
  if (['_forms', '_lps', 'media', 'api', 'sitemap.xml', 'robots.txt', '404', '_preview'].includes(s.split('/')[0])) return 'That URL is reserved'
  if (pages.some((p) => p.id !== selfId && !p.isHomepage && p.slug === s)) return 'Another page already uses this URL'
  return null
}

export async function createPage(site: Website, uid: string, name: string, slug: string, contentJson?: string) {
  const id = shortId()
  const batch = writeBatch(db)
  batch.set(doc(db, 'pages', id), {
    websiteId: site.id,
    workspaceId: site.workspaceId,
    name: name.trim(),
    slug: slugify(slug),
    isHomepage: false,
    contentJson: contentJson || JSON.stringify({ root: { props: {} }, content: [], zones: {} }),
    revision: 1,
    seo: {},
    protection: null,
    order: (site.pageOrder || []).length,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    updatedBy: uid,
    publishedVersion: null,
  })
  batch.update(doc(db, 'websites', site.id), { pageOrder: [...(site.pageOrder || []), id], updatedAt: serverTimestamp() })
  await batch.commit()
  return id
}

export async function duplicatePage(site: Website, page: Page, uid: string, existing: Page[]) {
  let slug = `${page.slug || 'home'}-copy`
  let i = 2
  while (existing.some((p) => p.slug === slug)) slug = `${page.slug || 'home'}-copy-${i++}`
  const data = parseContent(page.contentJson)
  data.content = (data.content as PuckItem[]).map((it) => cloneWithNewIds(headlessConfig, it, puckId)) as never
  return createPage(site, uid, `${page.name} (copy)`, slug, JSON.stringify(data))
}

export async function updatePage(id: string, patch: Partial<Page>, uid: string) {
  const { id: _omit, contentJson: _c, revision: _r, ...rest } = patch as Page
  void _omit
  void _c
  void _r
  await updateDoc(doc(db, 'pages', id), { ...rest, updatedAt: serverTimestamp(), updatedBy: uid } as DocumentData)
}

export async function setHomepage(site: Website, pages: Page[], pageId: string, uid: string) {
  const batch = writeBatch(db)
  for (const p of pages) {
    if (p.id === pageId) batch.update(doc(db, 'pages', p.id), { isHomepage: true, slug: '', updatedAt: serverTimestamp(), updatedBy: uid })
    else if (p.isHomepage) batch.update(doc(db, 'pages', p.id), { isHomepage: false, slug: slugify(p.name) || `page-${p.id.slice(0, 4)}`, updatedAt: serverTimestamp(), updatedBy: uid })
  }
  batch.update(doc(db, 'websites', site.id), { homePageId: pageId, updatedAt: serverTimestamp() })
  await batch.commit()
}

export async function reorderPages(siteId: string, order: string[]) {
  await updateDoc(doc(db, 'websites', siteId), { pageOrder: order, updatedAt: serverTimestamp() })
}

export async function deletePage(site: Website, page: Page) {
  if (page.isHomepage) throw new Error('Choose another homepage before deleting this page.')
  const batch = writeBatch(db)
  batch.delete(doc(db, 'pages', page.id))
  batch.update(doc(db, 'websites', site.id), {
    pageOrder: (site.pageOrder || []).filter((id) => id !== page.id),
    ...(site.settings?.notFoundPageId === page.id ? { 'settings.notFoundPageId': null } : {}),
    updatedAt: serverTimestamp(),
  })
  await batch.commit()
}

export class RevisionConflictError extends Error {
  remoteRevision: number
  constructor(remote: number) {
    super('This page was changed in another tab or by a collaborator.')
    this.remoteRevision = remote
  }
}

/**
 * Save page content with optimistic concurrency. The write only succeeds when the stored revision
 * still equals `baseRevision`, so an older save can never overwrite newer content.
 */
export async function savePageContent(pageId: string, contentJson: string, baseRevision: number, uid: string): Promise<number> {
  if (contentJson.length > 900_000) throw new Error('This page is too large to save (over ~900 KB). Split it into multiple pages.')
  return runTransaction(db, async (tx) => {
    const ref = doc(db, 'pages', pageId)
    const snap = await tx.get(ref)
    if (!snap.exists()) throw new Error('This page no longer exists.')
    const remote = (snap.data().revision as number) || 0
    if (remote !== baseRevision) throw new RevisionConflictError(remote)
    const next = remote + 1
    tx.update(ref, { contentJson, revision: next, updatedAt: serverTimestamp(), updatedBy: uid })
    tx.update(doc(db, 'websites', snap.data().websiteId), { updatedAt: serverTimestamp() })
    return next
  })
}

/* -------------------------------------------------------------- versions */

export async function saveVersion(page: Page, contentJson: string, uid: string, label?: string) {
  const prev = await getDocs(query(collection(db, 'pageVersions'), where('workspaceId', '==', page.workspaceId), where('pageId', '==', page.id), orderBy('versionNumber', 'desc'), limit(1)))
  const versionNumber = ((prev.docs[0]?.data().versionNumber as number) || 0) + 1
  const id = shortId()
  const batch = writeBatch(db)
  batch.set(doc(db, 'pageVersions', id), {
    pageId: page.id,
    websiteId: page.websiteId,
    workspaceId: page.workspaceId,
    versionNumber,
    contentJson,
    label: label || '',
    createdAt: serverTimestamp(),
    createdBy: uid,
  })
  await batch.commit()
  return versionNumber
}

export async function listVersions(page: Pick<Page, 'id' | 'workspaceId'>, max = 30): Promise<PageVersion[]> {
  const snap = await getDocs(query(collection(db, 'pageVersions'), where('workspaceId', '==', page.workspaceId), where('pageId', '==', page.id), orderBy('versionNumber', 'desc'), limit(max)))
  return snap.docs.map((d) => withId<PageVersion>(d))
}

export async function deleteVersion(id: string) {
  await deleteDoc(doc(db, 'pageVersions', id))
}

/* -------------------------------------------------------------- frozen items */

export function subscribeFrozen(workspaceId: string, websiteId: string, cb: (items: FrozenItem[]) => void) {
  return onSnapshot(
    query(collection(db, 'frozenItems'), where('workspaceId', '==', workspaceId), where('websiteId', '==', websiteId)),
    (snap) => cb(snap.docs.map((d) => withId<FrozenItem>(d)).sort((a, b) => a.order - b.order)),
    () => cb([]),
  )
}
export async function listFrozen(workspaceId: string, websiteId: string): Promise<FrozenItem[]> {
  const snap = await getDocs(query(collection(db, 'frozenItems'), where('workspaceId', '==', workspaceId), where('websiteId', '==', websiteId)))
  return snap.docs.map((d) => withId<FrozenItem>(d)).sort((a, b) => a.order - b.order)
}
export async function createFrozen(site: Pick<Website, 'id' | 'workspaceId'>, uid: string, item: PuckItem, name: string, position: 'top' | 'bottom') {
  const id = shortId()
  await setDoc(doc(db, 'frozenItems', id), {
    workspaceId: site.workspaceId,
    websiteId: site.id,
    name: name.slice(0, 80) || 'Frozen item',
    position,
    itemJson: JSON.stringify(item),
    excludePageIds: [],
    order: Date.now(),
    updatedAt: serverTimestamp(),
    updatedBy: uid,
  })
  return id
}
export const updateFrozen = (id: string, patch: Partial<Pick<FrozenItem, 'name' | 'position' | 'itemJson' | 'excludePageIds' | 'order'>>, uid: string) =>
  updateDoc(doc(db, 'frozenItems', id), { ...patch, updatedAt: serverTimestamp(), updatedBy: uid })
export const deleteFrozen = (id: string) => deleteDoc(doc(db, 'frozenItems', id))

import { collection, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where, writeBatch, type DocumentData } from 'firebase/firestore'
import { api } from '@/lib/api'
import { db } from '@/lib/firebase'
import { shortId } from '@/lib/utils'
import type { Asset, Domain, FormSubmission, Invitation, PublishingJob, ReusableComponent, Role, WorkspaceMember } from '@/shared/types'

const withId = <T,>(d: { id: string; data: () => DocumentData }) => ({ id: d.id, ...(d.data() as object) }) as T
const byCreated = (a: { createdAt?: unknown }, b: { createdAt?: unknown }) => millis(b.createdAt) - millis(a.createdAt)
function millis(v: unknown) {
  return v && typeof v === 'object' && 'toMillis' in v ? (v as { toMillis: () => number }).toMillis() : 0
}

function live<T>(coll: string, workspaceId: string, cb: (rows: T[]) => void, extra: [string, unknown][] = []) {
  let qy = query(collection(db, coll), where('workspaceId', '==', workspaceId))
  for (const [f, v] of extra) qy = query(qy, where(f, '==', v))
  return onSnapshot(qy, (snap) => cb(snap.docs.map((d) => withId<T>(d)).sort(byCreated as never)), () => cb([]))
}

/* ------------------------------------------------------------- team */
export const subscribeMembers = (ws: string, cb: (m: WorkspaceMember[]) => void) => live<WorkspaceMember>('workspaceMembers', ws, cb)
export const subscribeInvitations = (ws: string, cb: (m: Invitation[]) => void) => live<Invitation>('invitations', ws, (rows) => cb(rows.filter((r) => r.status === 'pending')))

export async function inviteMember(opts: { workspaceId: string; workspaceName: string; email: string; role: Exclude<Role, 'owner'>; uid: string; inviterName: string }) {
  const email = opts.email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address')
  const id = `${opts.workspaceId}_${email}`
  await setDoc(doc(db, 'invitations', id), {
    workspaceId: opts.workspaceId,
    workspaceName: opts.workspaceName,
    email,
    role: opts.role,
    invitedBy: opts.uid,
    invitedByName: opts.inviterName,
    status: 'pending',
    createdAt: serverTimestamp(),
  })
  return id
}
export const revokeInvitation = (id: string) => updateDoc(doc(db, 'invitations', id), { status: 'revoked' })
export const changeMemberRole = (memberId: string, role: Role) => updateDoc(doc(db, 'workspaceMembers', memberId), { role })
export const removeMember = (memberId: string) => deleteDoc(doc(db, 'workspaceMembers', memberId))
export const renameWorkspace = (id: string, name: string) => updateDoc(doc(db, 'workspaces', id), { name })

/* ------------------------------------------------------------- assets */
export const subscribeAssets = (ws: string, cb: (a: Asset[]) => void) => live<Asset>('assets', ws, cb)
export const renameAsset = (id: string, name: string) => updateDoc(doc(db, 'assets', id), { name: name.trim() })
export const moveAsset = (id: string, websiteId: string | null) => updateDoc(doc(db, 'assets', id), { websiteId })
export const deleteAsset = (id: string) => api(`/api/assets/${encodeURIComponent(id)}`, { method: 'DELETE' })

/* ------------------------------------------------------------- reusable components */
export const subscribeReusables = (ws: string, cb: (a: ReusableComponent[]) => void) => live<ReusableComponent>('reusableComponents', ws, cb)
export async function saveReusable(ws: string, name: string, item: unknown, id?: string) {
  const rid = id || shortId()
  await setDoc(
    doc(db, 'reusableComponents', rid),
    { workspaceId: ws, name: name.trim() || 'Untitled component', contentJson: JSON.stringify(item), updatedAt: serverTimestamp(), ...(id ? {} : { createdAt: serverTimestamp() }) },
    { merge: true },
  )
  return rid
}
export const renameReusable = (id: string, name: string) => updateDoc(doc(db, 'reusableComponents', id), { name, updatedAt: serverTimestamp() })
export const deleteReusable = (id: string) => deleteDoc(doc(db, 'reusableComponents', id))

/* ------------------------------------------------------------- custom templates */
export type CustomTemplate = { id: string; workspaceId: string; name: string; description: string; category: string; pagesJson: string; globalStyles?: object; createdAt?: unknown }
export const subscribeTemplates = (ws: string, cb: (a: CustomTemplate[]) => void) => live<CustomTemplate>('templates', ws, cb)
export async function saveTemplate(ws: string, t: Omit<CustomTemplate, 'id' | 'workspaceId'>) {
  const id = shortId()
  await setDoc(doc(db, 'templates', id), { ...t, workspaceId: ws, createdAt: serverTimestamp() })
  return id
}
export const deleteTemplate = (id: string) => deleteDoc(doc(db, 'templates', id))

/* ------------------------------------------------------------- domains */
export const subscribeDomains = (ws: string, cb: (a: Domain[]) => void) => live<Domain>('domains', ws, cb)

/* ------------------------------------------------------------- publishing */
export function subscribeJobs(ws: string, websiteId: string, cb: (a: PublishingJob[]) => void) {
  return onSnapshot(
    query(collection(db, 'publishingJobs'), where('workspaceId', '==', ws), where('websiteId', '==', websiteId), orderBy('startedAt', 'desc'), limit(20)),
    (snap) => cb(snap.docs.map((d) => withId<PublishingJob>(d))),
    () => cb([]),
  )
}

/* ------------------------------------------------------------- forms */
export function subscribeSubmissions(ws: string, websiteId: string | null, cb: (a: FormSubmission[]) => void) {
  let qy = query(collection(db, 'formSubmissions'), where('workspaceId', '==', ws))
  if (websiteId) qy = query(qy, where('websiteId', '==', websiteId))
  qy = query(qy, orderBy('submittedAt', 'desc'), limit(200))
  return onSnapshot(qy, (snap) => cb(snap.docs.map((d) => withId<FormSubmission>(d))), () => cb([]))
}
export const setSubmissionStatus = (id: string, status: FormSubmission['status']) => updateDoc(doc(db, 'formSubmissions', id), { status })
export const deleteSubmission = (id: string) => deleteDoc(doc(db, 'formSubmissions', id))

/* ------------------------------------------------------------- analytics */
export type DailyStats = { id: string; websiteId: string; date: string; views: number; visitors: number; pages?: Record<string, number>; referrers?: Record<string, number>; devices?: Record<string, number> }
export async function loadAnalytics(ws: string, websiteId: string, fromDate: string): Promise<DailyStats[]> {
  const snap = await getDocs(query(collection(db, 'analyticsDaily'), where('workspaceId', '==', ws), where('websiteId', '==', websiteId), where('date', '>=', fromDate), orderBy('date', 'asc')))
  return snap.docs.map((d) => withId<DailyStats>(d))
}

/* ------------------------------------------------------------- audit log */
export async function recentAudit(ws: string) {
  const snap = await getDocs(query(collection(db, 'auditLogs'), where('workspaceId', '==', ws), orderBy('createdAt', 'desc'), limit(50)))
  return snap.docs.map((d) => withId<{ id: string; action: string; actorEmail?: string; target?: string; createdAt?: unknown; details?: Record<string, unknown> }>(d))
}

export async function writeBatchDeletes(paths: string[]) {
  const b = writeBatch(db)
  paths.forEach((p) => b.delete(doc(db, p)))
  await b.commit()
}

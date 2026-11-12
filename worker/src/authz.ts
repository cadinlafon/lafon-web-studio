import type { AuthUser } from './auth'
import type { Env } from './env'
import { commit, getDoc, SERVER_TIME, type Doc } from './firestore'
import { HttpError, randomId } from './http'
import { hasRole, type Role } from '../../src/shared/types'

/** Load the caller's membership from Firestore (never trust roles sent by the browser). */
export async function requireRole(env: Env, user: AuthUser, workspaceId: string, min: Role): Promise<Role> {
  if (!workspaceId || typeof workspaceId !== 'string') throw new HttpError(400, 'workspaceId required')
  const m = await getDoc(env, `workspaceMembers/${workspaceId}_${user.uid}`)
  if (!m || m.userId !== user.uid) throw new HttpError(403, 'You are not a member of this workspace')
  if (!hasRole(m.role, min)) throw new HttpError(403, `This action requires the ${min} role`)
  return m.role as Role
}

export async function loadWebsiteFor(env: Env, user: AuthUser, websiteId: string, min: Role): Promise<{ site: Doc; role: Role }> {
  if (!/^[A-Za-z0-9_-]{4,64}$/.test(websiteId)) throw new HttpError(400, 'Invalid website id')
  const site = await getDoc(env, `websites/${websiteId}`)
  if (!site) throw new HttpError(404, 'Website not found')
  const role = await requireRole(env, user, site.workspaceId, min)
  return { site, role }
}

export async function audit(env: Env, user: AuthUser, workspaceId: string, action: string, target?: string, details?: Record<string, unknown>) {
  try {
    await commit(env, [{ path: `auditLogs/${randomId(12)}`, data: { workspaceId, action, actorUid: user.uid, actorEmail: user.email, target: target || '', details: details || {}, createdAt: SERVER_TIME }, mustNotExist: true }])
  } catch (e) {
    console.warn('audit log failed', e)
  }
}

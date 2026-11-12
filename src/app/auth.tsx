import { onAuthStateChanged, signOut as fbSignOut, type User } from 'firebase/auth'
import { collection, doc, getDoc, onSnapshot, query, serverTimestamp, setDoc, where, writeBatch } from 'firebase/firestore'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { auth, db } from '@/lib/firebase'
import { shortId } from '@/lib/utils'
import { hasRole, type Invitation, type Role, type Workspace, type WorkspaceMember } from '@/shared/types'

type AuthState = {
  user: User | null
  loading: boolean
  memberships: WorkspaceMember[]
  workspaces: Record<string, Workspace>
  workspaceId: string | null
  workspace: Workspace | null
  role: Role | null
  can: (min: Role) => boolean
  invites: Invitation[]
  switchWorkspace: (id: string) => void
  createWorkspace: (name: string) => Promise<string>
  acceptInvite: (inv: Invitation) => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthState | null>(null)
const WS_KEY = 'lps.workspace'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [memberships, setMemberships] = useState<WorkspaceMember[] | null>(null)
  const [workspaces, setWorkspaces] = useState<Record<string, Workspace>>({})
  const [invites, setInvites] = useState<Invitation[]>([])
  const [workspaceId, setWorkspaceId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(WS_KEY)
    } catch {
      return null
    }
  })

  useEffect(
    () =>
      onAuthStateChanged(auth, (u) => {
        setUser(u)
        setAuthLoading(false)
        if (!u) {
          setMemberships(null)
          setInvites([])
        }
      }),
    [],
  )

  // Profile document + memberships + pending invitations.
  useEffect(() => {
    if (!user) return
    setDoc(doc(db, 'users', user.uid), { uid: user.uid, email: user.email, displayName: user.displayName || '', lastLoginAt: serverTimestamp() }, { merge: true }).catch(() => {})
    const unsubs = [
      onSnapshot(query(collection(db, 'workspaceMembers'), where('userId', '==', user.uid)), (snap) => {
        setMemberships(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<WorkspaceMember, 'id'>) })))
      }, () => setMemberships([])),
    ]
    if (user.email && user.emailVerified) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'invitations'), where('email', '==', user.email.toLowerCase()), where('status', '==', 'pending')),
          (snap) => setInvites(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Invitation, 'id'>) }))),
          () => setInvites([]),
        ),
      )
    }
    return () => unsubs.forEach((u) => u())
  }, [user])

  // Workspace documents for each membership.
  useEffect(() => {
    if (!memberships) return
    const unsubs = memberships.map((m) =>
      onSnapshot(doc(db, 'workspaces', m.workspaceId), (d) => {
        if (d.exists()) setWorkspaces((prev) => ({ ...prev, [d.id]: { id: d.id, ...(d.data() as Omit<Workspace, 'id'>) } }))
      }, () => {}),
    )
    return () => unsubs.forEach((u) => u())
  }, [memberships])

  // Keep a valid current workspace selected.
  useEffect(() => {
    if (!memberships || memberships.length === 0) return
    if (!workspaceId || !memberships.some((m) => m.workspaceId === workspaceId)) {
      const owned = memberships.find((m) => m.role === 'owner') || memberships[0]
      setWorkspaceId(owned.workspaceId)
    }
  }, [memberships, workspaceId])

  useEffect(() => {
    try {
      if (workspaceId) localStorage.setItem(WS_KEY, workspaceId)
    } catch {
      /* storage unavailable */
    }
  }, [workspaceId])

  const createWorkspace = useCallback(
    async (name: string) => {
      if (!user) throw new Error('Not signed in')
      const id = shortId()
      const batch = writeBatch(db)
      batch.set(doc(db, 'workspaces', id), { name: name.trim() || 'My workspace', ownerId: user.uid, createdAt: serverTimestamp(), settings: {} })
      batch.set(doc(db, 'workspaceMembers', `${id}_${user.uid}`), {
        workspaceId: id,
        userId: user.uid,
        email: (user.email || '').toLowerCase(),
        displayName: user.displayName || '',
        role: 'owner',
        invitedAt: serverTimestamp(),
        acceptedAt: serverTimestamp(),
      })
      await batch.commit()
      setWorkspaceId(id)
      return id
    },
    [user],
  )

  const acceptInvite = useCallback(
    async (inv: Invitation) => {
      if (!user) throw new Error('Not signed in')
      const batch = writeBatch(db)
      batch.set(doc(db, 'workspaceMembers', `${inv.workspaceId}_${user.uid}`), {
        workspaceId: inv.workspaceId,
        userId: user.uid,
        email: (user.email || '').toLowerCase(),
        displayName: user.displayName || '',
        role: inv.role,
        invitedAt: inv.createdAt ?? serverTimestamp(),
        acceptedAt: serverTimestamp(),
        invitationId: inv.id,
      })
      batch.update(doc(db, 'invitations', inv.id), { status: 'accepted', acceptedBy: user.uid, acceptedAt: serverTimestamp() })
      await batch.commit()
      setWorkspaceId(inv.workspaceId)
    },
    [user],
  )

  const membership = memberships?.find((m) => m.workspaceId === workspaceId) || null
  const role = membership?.role ?? null

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading: authLoading || (!!user && memberships === null),
      memberships: memberships || [],
      workspaces,
      workspaceId: membership ? workspaceId : null,
      workspace: (workspaceId && workspaces[workspaceId]) || null,
      role,
      can: (min: Role) => hasRole(role, min),
      invites,
      switchWorkspace: setWorkspaceId,
      createWorkspace,
      acceptInvite,
      signOut: () => fbSignOut(auth),
    }),
    [user, authLoading, memberships, workspaces, workspaceId, membership, role, invites, createWorkspace, acceptInvite],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth outside AuthProvider')
  return v
}

/** Workspace-scoped hook for pages that require an active workspace. */
export function useWorkspace() {
  const a = useAuth()
  if (!a.workspaceId || !a.user) throw new Error('No active workspace')
  return { ...a, workspaceId: a.workspaceId, user: a.user }
}

export async function workspaceExists(id: string) {
  return (await getDoc(doc(db, 'workspaces', id))).exists()
}

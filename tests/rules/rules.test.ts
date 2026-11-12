/**
 * Firestore security rules tests. Requires the Firestore emulator on 127.0.0.1:8080
 * (`npm run emulators` in another terminal, or `npm run test:rules`).
 */
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc, writeBatch, collection, getDocs, query, where, deleteDoc, serverTimestamp } from 'firebase/firestore'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest'

let env: RulesTestEnvironment
const WS = 'ws1'

const verified = (uid: string, email: string) => env.authenticatedContext(uid, { email, email_verified: true }).firestore()

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-lps-rules',
    firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8080 },
  })
})
afterAll(async () => env?.cleanup())

beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore()
    await setDoc(doc(db, 'workspaces', WS), { name: 'WS', ownerId: 'owner', createdAt: 1, settings: {} })
    for (const [uid, role] of [['owner', 'owner'], ['admin', 'admin'], ['editor', 'editor'], ['viewer', 'viewer']]) {
      await setDoc(doc(db, 'workspaceMembers', `${WS}_${uid}`), { workspaceId: WS, userId: uid, email: `${uid}@lps.test`, role })
    }
    await setDoc(doc(db, 'websites', 'site1'), { workspaceId: WS, name: 'Site', slug: 'site', status: 'draft', currentDeploymentId: null, primaryHostname: null, createdBy: 'owner' })
    await setDoc(doc(db, 'pages', 'page1'), { workspaceId: WS, websiteId: 'site1', name: 'Home', slug: '', isHomepage: true, contentJson: '{}', revision: 3 })
    await setDoc(doc(db, 'domains', 'example.com'), { workspaceId: WS, hostname: 'example.com' })
  })
})

describe('workspaces & membership', () => {
  it('lets a verified user bootstrap their own workspace as owner', async () => {
    const db = verified('newbie', 'newbie@lps.test')
    const b = writeBatch(db)
    b.set(doc(db, 'workspaces', 'ws2'), { name: 'Mine', ownerId: 'newbie', createdAt: serverTimestamp(), settings: {} })
    b.set(doc(db, 'workspaceMembers', 'ws2_newbie'), { workspaceId: 'ws2', userId: 'newbie', email: 'newbie@lps.test', role: 'owner' })
    await assertSucceeds(b.commit())
  })
  it('blocks joining an existing workspace as owner', async () => {
    const db = verified('intruder', 'intruder@lps.test')
    await assertFails(setDoc(doc(db, 'workspaceMembers', `${WS}_intruder`), { workspaceId: WS, userId: 'intruder', email: 'intruder@lps.test', role: 'owner' }))
    await assertFails(setDoc(doc(db, 'workspaceMembers', `${WS}_intruder`), { workspaceId: WS, userId: 'intruder', email: 'intruder@lps.test', role: 'editor' }))
  })
  it('allows accepting an invitation only with the invited role and email', async () => {
    await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), 'invitations', `${WS}_guest@lps.test`), { workspaceId: WS, email: 'guest@lps.test', role: 'editor', status: 'pending', invitedBy: 'owner' }))
    const db = verified('guest', 'guest@lps.test')
    await assertFails(setDoc(doc(db, 'workspaceMembers', `${WS}_guest`), { workspaceId: WS, userId: 'guest', email: 'guest@lps.test', role: 'admin' }))
    await assertSucceeds(setDoc(doc(db, 'workspaceMembers', `${WS}_guest`), { workspaceId: WS, userId: 'guest', email: 'guest@lps.test', role: 'editor' }))
    const other = verified('someone', 'someone@lps.test')
    await assertFails(setDoc(doc(other, 'workspaceMembers', `${WS}_someone`), { workspaceId: WS, userId: 'someone', email: 'someone@lps.test', role: 'editor' }))
  })
  it('requires a verified email', async () => {
    const db = env.authenticatedContext('owner', { email: 'owner@lps.test', email_verified: false }).firestore()
    await assertFails(getDoc(doc(db, 'websites', 'site1')))
  })
  it('only lets owners change roles, never to owner', async () => {
    await assertFails(updateDoc(doc(verified('admin', 'admin@lps.test'), 'workspaceMembers', `${WS}_editor`), { role: 'admin' }))
    await assertSucceeds(updateDoc(doc(verified('owner', 'owner@lps.test'), 'workspaceMembers', `${WS}_editor`), { role: 'admin' }))
    await assertFails(updateDoc(doc(verified('owner', 'owner@lps.test'), 'workspaceMembers', `${WS}_viewer`), { role: 'owner' }))
  })
})

describe('websites & pages', () => {
  it('hides workspace data from non-members', async () => {
    const db = verified('stranger', 'stranger@lps.test')
    await assertFails(getDoc(doc(db, 'websites', 'site1')))
    await assertFails(getDocs(query(collection(db, 'pages'), where('workspaceId', '==', WS))))
  })
  it('lets viewers read but not write', async () => {
    const db = verified('viewer', 'viewer@lps.test')
    await assertSucceeds(getDoc(doc(db, 'pages', 'page1')))
    await assertFails(updateDoc(doc(db, 'pages', 'page1'), { contentJson: '{"x":1}', revision: 4, updatedBy: 'viewer' }))
  })
  it('lets editors save content only by advancing the revision by one', async () => {
    const db = verified('editor', 'editor@lps.test')
    await assertSucceeds(updateDoc(doc(db, 'pages', 'page1'), { contentJson: '{"a":1}', revision: 4, updatedBy: 'editor', updatedAt: serverTimestamp() }))
    // Stale writer still at revision 3 → 4 now fails.
    await assertFails(updateDoc(doc(db, 'pages', 'page1'), { contentJson: '{"stale":1}', revision: 4, updatedBy: 'editor' }))
    await assertFails(updateDoc(doc(db, 'pages', 'page1'), { name: 'Renamed', updatedBy: 'editor' }))
  })
  it('keeps deployment fields server-only', async () => {
    const db = verified('admin', 'admin@lps.test')
    await assertSucceeds(updateDoc(doc(db, 'websites', 'site1'), { name: 'New name' }))
    await assertFails(updateDoc(doc(db, 'websites', 'site1'), { currentDeploymentId: 'fake' }))
    await assertFails(updateDoc(doc(db, 'websites', 'site1'), { primaryHostname: 'evil.com' }))
    await assertFails(updateDoc(doc(db, 'websites', 'site1'), { status: 'published' }))
    await assertFails(updateDoc(doc(db, 'websites', 'site1'), { workspaceId: 'other' }))
  })
  it('only owners delete websites', async () => {
    await assertFails(deleteDoc(doc(verified('admin', 'admin@lps.test'), 'websites', 'site1')))
    await assertSucceeds(deleteDoc(doc(verified('owner', 'owner@lps.test'), 'websites', 'site1')))
  })
})

describe('server-only collections', () => {
  it('blocks client writes to domains, jobs, submissions, assets and preview tokens', async () => {
    const db = verified('owner', 'owner@lps.test')
    await assertSucceeds(getDoc(doc(db, 'domains', 'example.com')))
    await assertFails(setDoc(doc(db, 'domains', 'evil.com'), { workspaceId: WS, hostname: 'evil.com' }))
    await assertFails(setDoc(doc(db, 'publishingJobs', 'j'), { workspaceId: WS }))
    await assertFails(setDoc(doc(db, 'formSubmissions', 's'), { workspaceId: WS }))
    await assertFails(setDoc(doc(db, 'assets', 'a'), { workspaceId: WS }))
    await assertFails(getDoc(doc(db, 'previewTokens', 'anything')))
  })
})

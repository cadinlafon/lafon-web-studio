// Creates fake Google accounts in the local Firebase Auth emulator (never touches a real project).
// They then show up in the emulator's "Sign in with Google" popup. Prints an ID token for each,
// which is handy for calling the local Worker API with curl.
// Usage: node scripts/seed-emulator.mjs
import { readFileSync } from 'node:fs'

const AUTH = process.env.AUTH_EMULATOR ?? 'http://127.0.0.1:9099'
const { users } = JSON.parse(readFileSync(new URL('./seed-users.json', import.meta.url)))

for (const u of users) {
  // The emulator accepts an unsigned JSON "id_token" for any IdP.
  const idToken = JSON.stringify({ sub: u.sub, email: u.email, email_verified: true, name: u.displayName })
  const res = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ requestUri: 'http://localhost', postBody: `id_token=${encodeURIComponent(idToken)}&providerId=google.com`, returnSecureToken: true }),
  })
  const body = await res.json()
  if (!res.ok) throw new Error(JSON.stringify(body))
  console.log(`✔ ${u.email} (Google, verified)`)
  if (process.argv.includes('--tokens')) console.log(body.idToken)
}

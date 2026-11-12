// Stores a Firebase service-account key in worker/.dev.vars (local Worker only; the file is git-ignored).
// Usage: node scripts/set-service-account.mjs ~/Downloads/farm-ops-app-firebase-adminsdk-xxxx.json
// For the deployed Worker use: cd worker && npx wrangler secret put FIREBASE_SERVICE_ACCOUNT
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const file = process.argv[2]
if (!file) throw new Error('Pass the path to the downloaded service-account JSON file')
const key = JSON.parse(readFileSync(file, 'utf8'))
if (key.type !== 'service_account' || !key.private_key || !key.client_email) throw new Error('That is not a service-account key file')
const vars = new URL('../worker/.dev.vars', import.meta.url)
let text = existsSync(vars) ? readFileSync(vars, 'utf8') : ''
const line = `FIREBASE_SERVICE_ACCOUNT='${JSON.stringify(key)}'`
text = /^FIREBASE_SERVICE_ACCOUNT=.*$/m.test(text) ? text.replace(/^FIREBASE_SERVICE_ACCOUNT=.*$/m, () => line) : `${text.trimEnd()}\n${line}\n`
writeFileSync(vars, text)
console.log(`✔ Saved key for ${key.client_email} (project ${key.project_id}) to worker/.dev.vars — restart \`npm run worker:dev\`.`)

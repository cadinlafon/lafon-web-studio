import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, initializeFirestore, persistentLocalCache, persistentMultipleTabManager } from 'firebase/firestore'

const env = import.meta.env
export const USE_EMULATORS = env.VITE_USE_EMULATORS === 'true'

const config = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'demo-key',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'demo-lafon-page-studio.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'demo-lafon-page-studio',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || undefined,
  appId: env.VITE_FIREBASE_APP_ID || 'demo-app',
}

export const firebaseConfigured = USE_EMULATORS || !!env.VITE_FIREBASE_API_KEY

export const app = initializeApp(config)
export const auth = getAuth(app)
export const db = initializeFirestore(app, {
  localCache: USE_EMULATORS ? undefined : persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  ignoreUndefinedProperties: true,
})

if (USE_EMULATORS) {
  connectAuthEmulator(auth, `http://${env.VITE_EMULATOR_HOST || '127.0.0.1'}:9099`, { disableWarnings: true })
  connectFirestoreEmulator(db, env.VITE_EMULATOR_HOST || '127.0.0.1', 8080)
}

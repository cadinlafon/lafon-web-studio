export interface Env {
  /** Published-site storage: Workers KV (preferred, free) or R2. At least one must be bound. */
  SITES?: KVNamespace
  BUCKET?: R2Bucket
  FORM_LIMITER?: RateLimit
  PASSWORD_LIMITER?: RateLimit
  AI_LIMITER?: RateLimit
  /** OpenRouter key for the AI page agent (free models only). */
  OPENROUTER_API_KEY?: string
  FIREBASE_PROJECT_ID: string
  ALLOWED_ORIGINS: string
  API_HOST: string
  PUBLIC_BASE_URL: string
  WORKER_SCRIPT_NAME: string
  SAAS_ZONE_ID?: string
  SAAS_CNAME_TARGET?: string
  FIRESTORE_EMULATOR_HOST?: string
  AUTH_EMULATOR?: string
  FIREBASE_SERVICE_ACCOUNT?: string
  CLOUDFLARE_API_TOKEN?: string
  CLOUDFLARE_ACCOUNT_ID?: string
  SESSION_SECRET?: string
  /** Backblaze B2 (S3-compatible) media storage. */
  B2_BUCKET?: string
  B2_ENDPOINT?: string
  B2_KEY_ID?: string
  B2_APPLICATION_KEY?: string
}

export const VERSION = '0.1.0'

export const isEmulator = (env: Env) => !!env.FIRESTORE_EMULATOR_HOST
export const baseUrl = (env: Env) => env.PUBLIC_BASE_URL.replace(/\/+$/, '')

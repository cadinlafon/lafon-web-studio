import type { FormIntegrations, MaskedIntegrations, IntegrationKind } from '@/shared/integrations'
import { api, apiBlob } from '@/lib/api'
import type { PublishingJob } from '@/shared/types'

export type PublishResult = { job: PublishingJob; url: string }

export const publishWebsite = (websiteId: string) => api<PublishResult>(`/api/websites/${websiteId}/publish`, { method: 'POST', body: {} })
export const rollbackWebsite = (websiteId: string, deploymentId: string) => api<PublishResult>(`/api/websites/${websiteId}/rollback`, { method: 'POST', body: { deploymentId } })
export const unpublishWebsite = (websiteId: string) => api(`/api/websites/${websiteId}/unpublish`, { method: 'POST', body: { deleteFiles: false } })
export async function exportWebsite(websiteId: string, filename: string) {
  const blob = await apiBlob(`/api/websites/${websiteId}/export`)
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

export type PreviewToken = { id: string; websiteId: string; url: string; expiresAt: string; createdAt: string; revoked?: boolean }
export const listPreviewTokens = (websiteId: string) => api<{ tokens: PreviewToken[] }>(`/api/websites/${websiteId}/preview-tokens`)
export const createPreviewToken = (websiteId: string, hours: number) => api<PreviewToken>(`/api/websites/${websiteId}/preview-tokens`, { method: 'POST', body: { hours } })
export const revokePreviewToken = (websiteId: string, id: string) => api(`/api/websites/${websiteId}/preview-tokens/${id}`, { method: 'DELETE' })

export type ApiHealth = { ok: boolean; version: string; features: Record<string, boolean>; sitesBaseUrl: string; mediaBaseUrl: string; emulator: boolean }
export const getHealth = () => api<ApiHealth>('/api/health')

/** PBKDF2-SHA256 password hash for protected pages (100k iterations — the Workers runtime maximum). */
export async function hashPagePassword(password: string) {
  const iterations = 100_000
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256)
  const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u))
  return { enabled: true, salt: b64(salt), hash: b64(new Uint8Array(bits)), iterations }
}

export type CloudflareCheck = { configured: boolean; results: { check: string; ok: boolean; detail: string }[]; note?: string }
export const checkCloudflare = () => api<CloudflareCheck>('/api/cloudflare/check')

/* ------------------------------------------------------------------ integrations */
export type IntegrationPatch = { [K in IntegrationKind]?: Partial<NonNullable<FormIntegrations[K]>> | null }
export const getIntegrations = (websiteId: string) => api<MaskedIntegrations>(`/api/websites/${websiteId}/integrations`)
export const saveIntegrations = (websiteId: string, patch: IntegrationPatch) => api<MaskedIntegrations>(`/api/websites/${websiteId}/integrations`, { method: 'PUT', body: patch })
export const testIntegration = (websiteId: string, kind: IntegrationKind) => api<{ ok: boolean; message: string }>(`/api/websites/${websiteId}/integrations/test`, { method: 'POST', body: { kind } })
export const mailchimpLists = (websiteId: string, apiKey?: string) => api<{ lists: { id: string; name: string; members: number }[] }>(`/api/websites/${websiteId}/integrations/mailchimp/lists`, { method: 'POST', body: { apiKey } })

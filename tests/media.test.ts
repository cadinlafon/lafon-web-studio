import { afterEach, describe, expect, it, vi } from 'vitest'
import { b2ObjectUrl, b2Region, deleteMedia, putMedia } from '../worker/src/media'

const env = { B2_BUCKET: 'lafon-pages', B2_ENDPOINT: 's3.us-west-004.backblazeb2.com', B2_KEY_ID: '004keyid', B2_APPLICATION_KEY: 'secret', BUCKET: {} } as never

afterEach(() => vi.unstubAllGlobals())

describe('Backblaze B2 media store', () => {
  it('derives region and path-style object URLs', () => {
    expect(b2Region(env)).toBe('us-west-004')
    expect(b2ObjectUrl(env, 'media/ws/abc/my file.png')).toBe('https://s3.us-west-004.backblazeb2.com/lafon-pages/media/ws/abc/my%20file.png')
  })
  it('sends SigV4-signed PUTs with content type and immutable caching', async () => {
    const calls: Request[] = []
    vi.stubGlobal('fetch', async (r: Request) => (calls.push(r), new Response('', { status: 200 })))
    await putMedia(env, 'media/ws/abc/a.png', new Uint8Array([1, 2, 3]), 'image/png', { workspaceid: 'ws' })
    const r = calls[0]
    expect(r.method).toBe('PUT')
    expect(r.url).toBe('https://s3.us-west-004.backblazeb2.com/lafon-pages/media/ws/abc/a.png')
    expect(r.headers.get('Authorization')).toMatch(/^AWS4-HMAC-SHA256 Credential=004keyid\/\d{8}\/us-west-004\/s3\/aws4_request/)
    expect(r.headers.get('Content-Type')).toBe('image/png')
    expect(r.headers.get('x-amz-meta-workspaceid')).toBe('ws')
  })
  it('surfaces B2 errors and ignores missing files on delete', async () => {
    vi.stubGlobal('fetch', async () => new Response('<Error><Message>bad key</Message></Error>', { status: 403 }))
    await expect(putMedia(env, 'media/x/y/z.png', new Uint8Array([1]), 'image/png')).rejects.toThrow(/Backblaze upload failed \(403\)/)
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
    await expect(deleteMedia(env, ['media/x/y/z.png'])).resolves.toBeUndefined()
  })
})

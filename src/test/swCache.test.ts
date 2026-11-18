import { afterEach, describe, expect, it, vi } from 'vitest'

// The entry point only needs to run its start-up code here, not to render the app.
vi.mock('react-dom/client', () => ({ createRoot: () => ({ render: vi.fn() }) }))
vi.mock('@/App.tsx', () => ({ default: () => null }))

import viteConfig from '../../vite.config.ts?raw'
import { LEGACY_API_CACHE, dropLegacyApiCache } from '@/lib/swCache'

/** jsdom has no Cache API: each test that needs one puts its own in place. */
function stubCaches(deleteCache: (name: string) => Promise<boolean>) {
  const del = vi.fn(deleteCache)
  vi.stubGlobal('caches', { delete: del })
  return del
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('dropLegacyApiCache', () => {
  it('deletes the cache the service worker kept API answers in, and only that one', async () => {
    const del = stubCaches(async () => true)

    await expect(dropLegacyApiCache()).resolves.toBeUndefined()

    expect(del).toHaveBeenCalledTimes(1)
    expect(del).toHaveBeenCalledWith('api-cache')
  })

  it('asks for the deletion right away, so a caller that does not wait still gets it', () => {
    const del = stubCaches(() => new Promise<boolean>(() => {}))

    void dropLegacyApiCache()

    expect(del).toHaveBeenCalledWith(LEGACY_API_CACHE)
  })

  it('resolves on a device that never had that cache', async () => {
    stubCaches(async () => false)

    await expect(dropLegacyApiCache()).resolves.toBeUndefined()
  })

  it('does nothing where there is no Cache API', async () => {
    expect('caches' in window).toBe(false)

    await expect(dropLegacyApiCache()).resolves.toBeUndefined()
  })

  it('never rejects when Cache Storage refuses the deletion', async () => {
    const del = stubCaches(async () => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    })

    await expect(dropLegacyApiCache()).resolves.toBeUndefined()
    expect(del).toHaveBeenCalledTimes(1)
  })

  it('never rejects when the Cache API throws before it answers', async () => {
    const del = stubCaches(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    })

    await expect(dropLegacyApiCache()).resolves.toBeUndefined()
    expect(del).toHaveBeenCalledTimes(1)
  })
})

describe('app start', () => {
  it('deletes the cache an existing install still holds', async () => {
    const del = stubCaches(async () => true)

    await import('@/main')

    expect(del).toHaveBeenCalledTimes(1)
    expect(del).toHaveBeenCalledWith(LEGACY_API_CACHE)
  })
})

describe('service worker config', () => {
  it('has no runtime caching route: the service worker only precaches the app shell', () => {
    // Cache Storage is keyed by URL, not by user. A route that caches /api/ there hands one
    // account's answers to the next one on the device (see `lib/swCache.ts`).
    expect(viteConfig).toMatch(/globPatterns\s*:/)
    expect(viteConfig).not.toMatch(/runtimeCaching\s*:/)
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'

// The offline data (Dexie tables, outbox, deferred actions) is best-effort storage
// unless the app asks the browser to keep it. It asks once per page load, in the
// background, and only with a signed-in session: some browsers show a prompt.
const session = vi.hoisted(() => ({ token: null as string | null }))
vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(async () => ({ ok: true, json: async () => ({}) })),
  getStoredToken: () => session.token,
  logoutUser: vi.fn(async () => {
    session.token = null
  }),
  refreshSessionIfDue: vi.fn(async () => {}),
  saveTokens: vi.fn((access: string) => {
    session.token = access
  }),
}))

type StorageStub = { persist?: unknown; persisted?: unknown }

/** jsdom has no `navigator.storage`: each test puts in place the one it needs. */
function stubStorage(storage: StorageStub | undefined) {
  Object.defineProperty(navigator, 'storage', { value: storage, configurable: true })
}

/** The module keeps "already asked" for the page load: each test starts a new one. */
async function freshHelper() {
  vi.resetModules()
  return (await import('@/lib/persistStorage')).requestPersistentStorage
}

async function freshAuth() {
  vi.resetModules()
  return import('@/context/auth-context')
}

const settle = () => act(async () => {})

beforeEach(() => {
  session.token = null
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'storage')
})

describe('requestPersistentStorage', () => {
  it('asks the browser once, however many times it is called', async () => {
    const persist = vi.fn(async () => true)
    stubStorage({ persist, persisted: vi.fn(async () => false) })
    const request = await freshHelper()

    request()
    request()
    request()
    await settle()

    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('does not ask again when the storage is already persistent', async () => {
    const persist = vi.fn(async () => true)
    const persisted = vi.fn(async () => true)
    stubStorage({ persist, persisted })
    const request = await freshHelper()

    request()
    await settle()

    expect(persisted).toHaveBeenCalledTimes(1)
    expect(persist).not.toHaveBeenCalled()
  })

  it('asks on a browser that has persist() but not persisted()', async () => {
    const persist = vi.fn(async () => false)
    stubStorage({ persist })
    const request = await freshHelper()

    request()
    await settle()

    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('returns at once and blocks nothing while the browser has not answered', async () => {
    const persist = vi.fn(() => new Promise<boolean>(() => {}))
    stubStorage({ persist, persisted: vi.fn(async () => false) })
    const request = await freshHelper()

    expect(request()).toBeUndefined()
    await settle()

    expect(persist).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['no navigator.storage', undefined],
    ['a storage with no persist()', {}],
    ['a persist that is not a function', { persist: true }],
  ])('does nothing and does not throw with %s', async (_label, storage) => {
    stubStorage(storage)
    const request = await freshHelper()

    expect(() => request()).not.toThrow()
    await settle()
  })

  // Vitest fails the run on an unhandled rejection, so these also prove nothing escapes.
  it('swallows a rejection of persist()', async () => {
    const persist = vi.fn(async () => {
      throw new DOMException('The operation is insecure.', 'SecurityError')
    })
    stubStorage({ persist, persisted: vi.fn(async () => false) })
    const request = await freshHelper()

    expect(() => request()).not.toThrow()
    await settle()

    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('swallows a Storage API that throws before it answers', async () => {
    const persisted = vi.fn(() => {
      throw new TypeError('storage is not available')
    })
    const persist = vi.fn()
    stubStorage({ persist, persisted })
    const request = await freshHelper()

    expect(() => request()).not.toThrow()
    await settle()

    expect(persisted).toHaveBeenCalledTimes(1)
    expect(persist).not.toHaveBeenCalled()
  })

  it('takes a refusal quietly: the storage just stays best effort', async () => {
    const persist = vi.fn(async () => false)
    stubStorage({ persist, persisted: vi.fn(async () => false) })
    const request = await freshHelper()

    request()
    await settle()

    expect(persist).toHaveBeenCalledTimes(1)
  })
})

describe('AuthProvider and persistent storage', () => {
  it('never asks without a session: the public screens show no browser prompt', async () => {
    const persist = vi.fn(async () => true)
    stubStorage({ persist, persisted: vi.fn(async () => false) })
    const { AuthProvider } = await freshAuth()

    const view = render(<AuthProvider>ingresar</AuthProvider>)
    await settle()
    view.rerender(<AuthProvider>registro</AuthProvider>)
    await settle()

    expect(persist).not.toHaveBeenCalled()
  })

  it('asks once when the app opens with a session', async () => {
    session.token = 'access-1'
    const persist = vi.fn(async () => true)
    stubStorage({ persist, persisted: vi.fn(async () => false) })
    const { AuthProvider } = await freshAuth()

    const view = render(<AuthProvider>panel</AuthProvider>)
    await settle()
    view.rerender(<AuthProvider>insumos</AuthProvider>)
    await settle()

    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('asks when the user signs in, and not again for a later session of the same page load', async () => {
    const persist = vi.fn(async () => true)
    stubStorage({ persist, persisted: vi.fn(async () => false) })
    const { AuthProvider, useAuth } = await freshAuth()
    let auth!: ReturnType<typeof useAuth>
    function Probe() {
      auth = useAuth()
      return null
    }

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    )
    await settle()
    expect(persist).not.toHaveBeenCalled()

    await act(async () => auth.login('access-1', 'refresh-1'))
    expect(persist).toHaveBeenCalledTimes(1)

    await act(async () => auth.logout())
    await act(async () => auth.login('access-2', 'refresh-2'))
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('renders the app all the same on a browser without the Storage API', async () => {
    session.token = 'access-1'
    stubStorage(undefined)
    const { AuthProvider } = await freshAuth()

    const view = render(<AuthProvider>panel</AuthProvider>)
    await settle()

    expect(view.container.textContent).toBe('panel')
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

vi.mock('@react-oauth/google', () => ({ useGoogleLogin: () => () => undefined }))
vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
const login = vi.fn()
vi.mock('@/context/auth-context', () => ({
  useAuth: () => ({
    token: null,
    login,
    logout: vi.fn(),
    authReady: true,
    mustChangePassword: false,
    clearMustChangePassword: vi.fn(),
  }),
}))

import { db } from '@/lib/db'
import { LoginPage } from '@/features/auth/login-page'
import { foreignPendingCount } from '@/lib/localData'
import { addToOutbox } from '@/lib/outbox'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

function tokenFor(userId: string) {
  return `h.${btoa(JSON.stringify({ user_id: userId, tenant_id: 't1' }))}.s`
}

beforeEach(() => {
  resetFakeDb(fake)
  login.mockClear()
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response(JSON.stringify({ access: tokenFor('u2'), refresh: 'r' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
    ),
  )
})
afterEach(() => vi.unstubAllGlobals())

describe('foreignPendingCount', () => {
  it('counts pending changes only when another account owns the device data', async () => {
    await fake.sync_meta.put({ id: 'owner', last_sync: null, owner: 't1:u1' })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1' })

    expect(await foreignPendingCount('t1:u1')).toBe(0)
    expect(await foreignPendingCount('t1:u2')).toBe(1)
    expect(await foreignPendingCount(null)).toBe(0)
  })
})

async function submitLogin() {
  render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  )
  await userEvent.type(screen.getByPlaceholderText('tu@finca.com'), 'b@finca.co')
  await userEvent.type(screen.getByPlaceholderText('Mínimo 10 caracteres'), 'whatever-1234')
  await userEvent.click(screen.getByRole('button', { name: /entrar a terracore/i }))
}

describe('login as a different account with unsynced changes', () => {
  beforeEach(async () => {
    await fake.sync_meta.put({ id: 'owner', last_sync: null, owner: 't1:u1' })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1' })
  })

  it('asks first, and cancelling keeps the changes and signs nobody in', async () => {
    await submitLogin()

    expect(await screen.findByText(/cambios sin sincronizar de otra cuenta/i)).toBeInTheDocument()
    expect(login).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(login).not.toHaveBeenCalled()
    expect(await fake.outbox.count()).toBe(1)
  })

  it('discards them only when the person confirms', async () => {
    await submitLogin()
    await userEvent.click(await screen.findByRole('button', { name: 'Descartar y entrar' }))

    await waitFor(() => expect(login).toHaveBeenCalledTimes(1))
    expect(await fake.outbox.count()).toBe(0)
  })
})

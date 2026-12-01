import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'

// The header pill is the only place the sync state reaches the user, so a
// failed run and a read-only account must each say so there.
vi.mock('@/context/auth-context', () => ({
  useAuth: () => ({
    token: 'tok',
    login: vi.fn(),
    logout: vi.fn(),
    authReady: true,
    mustChangePassword: false,
    clearMustChangePassword: vi.fn(),
  }),
}))
const syncState = vi.hoisted(() => ({
  value: {} as Record<string, unknown>,
}))
vi.mock('@/context/SyncContext', () => ({ useSyncContext: () => syncState.value }))
vi.mock('@/components/layout/HeaderFacilityPicker', () => ({
  HeaderFacilityPicker: () => null,
  HeaderCompanyName: () => null,
}))
vi.mock('@/components/NotificacionesCampana', () => ({ NotificacionesCampana: () => null }))
vi.mock('@/components/shared/SyncRejections', () => ({ SyncRejectionsButton: () => null }))
vi.mock('@/hooks/useTour', () => ({ useTour: () => ({ resetAndStart: vi.fn() }) }))

import { AppLayout } from '@/components/layout/AppLayout'

const sync = vi.fn()
const BASE = {
  isSyncing: false,
  pendingCount: 0,
  isOnline: true,
  lastSync: '2026-11-13T10:00:00Z',
  lastError: null as string | null,
  readOnly: false,
  sync,
}

beforeEach(() => {
  sync.mockReset()
  localStorage.setItem('tc_access', `h.${btoa(JSON.stringify({ role: 'admin' }))}.s`)
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async () =>
        new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } }),
    ),
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

async function renderWith(state: Partial<typeof BASE>) {
  syncState.value = { ...BASE, ...state }
  render(
    <MemoryRouter initialEntries={['/panel']}>
      <AppLayout>
        <div>contenido</div>
      </AppLayout>
    </MemoryRouter>,
  )
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

describe('sync indicator', () => {
  it('turns a failed sync into a retry button that keeps the changes in view', async () => {
    await renderWith({ lastError: 'push failed: 500', pendingCount: 3 })

    const button = screen.getByRole('button', {
      name: /No se pudo sincronizar. Tus 3 cambios siguen guardados en este dispositivo/,
    })
    await userEvent.click(button)
    expect(sync).toHaveBeenCalled()
  })

  it('never shows the internal error text', async () => {
    await renderWith({ lastError: 'push failed: 500' })
    expect(screen.queryByText(/push failed/)).not.toBeInTheDocument()
  })

  it('says why changes wait when the account is read-only', async () => {
    await renderWith({ readOnly: true, pendingCount: 2 })
    expect(
      screen.getByLabelText(/Tu cuenta está en solo lectura: 2 cambios en espera/),
    ).toBeInTheDocument()
  })

  it('offline wins over a stale error: there is nothing to retry yet', async () => {
    await renderWith({ isOnline: false, lastError: 'push failed: 500' })
    expect(screen.queryByRole('button', { name: /No se pudo sincronizar/ })).toBeNull()
    expect(screen.getByLabelText('Sin conexión')).toBeInTheDocument()
  })
})

/**
 * The deferred REST actions end to end: the real `fetchWithAuth` with the
 * network cut, the real hooks, the saved GETs patched, then the connection
 * returns and the queue is replayed through the real `fetchLive`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('dexie-react-hooks', async () => (await import('@/test/liveQuery')).liveQueryModule())

import { db } from '@/lib/db'
import { fetchLive, fetchWithAuth, saveTokens } from '@/services/auth'
import { processPendingActions, isTempId } from '@/lib/pendingActions'
import { useUsuarios } from '@/hooks/useUsuarios'
import { useNotifications } from '@/hooks/useNotifications'
import { useBilling } from '@/hooks/useBilling'
import { useFacilityPermissions } from '@/hooks/useFacilityPermissions'
import {
  scheduleCancellation,
  revokeCancellation,
  saveReferralCode,
} from '@/features/billing/billingService'
import { requestExport, checkExportApproval, consumeExportApproval } from '@/services/exportRequest'
import { sendResetPassword, updateMe } from '@/features/usuarios/usuariosService'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'
import type { Usuario } from '@/features/usuarios/types'

const fake = db as unknown as FakeDb

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

let network = false
type Seen = { method: string; url: string; body: unknown }
let seen: Seen[] = []
let answers: Record<string, () => Response> = {}

function token(claims: Record<string, unknown>) {
  return `h.${btoa(JSON.stringify(claims))}.s`
}

beforeEach(() => {
  resetFakeDb(fake)
  localStorage.clear()
  saveTokens(token({ user_id: 'u-me', tenant_id: 't-1' }), 'refresh')
  network = false
  seen = []
  answers = {}
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!network) throw new TypeError('Failed to fetch')
      const url = String(input)
      const method = (init?.method ?? 'GET').toUpperCase()
      seen.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : null })
      const key = `${method} ${url}`
      const answer = answers[key] ?? answers[`${method} *`]
      return answer ? answer() : json({}, method === 'GET' ? 200 : 200)
    }),
  )
})
afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

async function readSaved(key: string) {
  const row = await fake.api_cache.get(key)
  return row ? JSON.parse(String(row.body)) : undefined
}

async function saveGet(key: string, body: unknown) {
  await fake.api_cache.put({ key, body: JSON.stringify(body), cached_at: 'then' })
}

const ANA: Usuario = {
  _uuid: '',
  id: '',
  nombre: 'Ana Gómez',
  rol: 'Operario',
  correo: 'ana@finca.co',
  telefono: '',
  position: '',
  documento: '',
  company_direction: '',
  farm_name: '',
  nit: '',
  avatar: null,
  activo: true,
  ultimoAcceso: '',
  ingreso: '',
}

/** What went to the server that changes something (the screens also reload with GETs). */
const writes = () => seen.filter((s) => s.method !== 'GET')

describe('Usuarios offline', () => {
  const MAPPED = {
    id: 'u-1',
    code: 'USR-001',
    full_name: 'Luis',
    role: 'operator',
    email: 'l@x.co',
    is_active: true,
  }

  beforeEach(async () => {
    await saveGet('/api/v1/auth/users/', { count: 1, next: null, results: [MAPPED] })
  })

  it('invites, edits and removes users with the lists reflecting each change at once', async () => {
    const { result } = renderHook(() => useUsuarios())
    await waitFor(() => expect(result.current.usuarios).toHaveLength(1))

    let invited: Awaited<ReturnType<typeof result.current.invite>> | undefined
    await act(async () => {
      invited = await result.current.invite(ANA)
    })

    expect(invited?.queued).toBe(true)
    expect(invited?.detail).toContain('ana@finca.co')
    await waitFor(() => expect(result.current.usuarios).toHaveLength(2))
    const pending = result.current.usuarios.find((u) => u.correo === 'ana@finca.co')!
    expect(pending.pending).toBe(true)
    expect(isTempId(pending._uuid)).toBe(true)

    await act(async () => {
      await result.current.update({
        ...result.current.usuarios.find((u) => u._uuid === 'u-1')!,
        rol: 'Administrador',
      })
    })
    expect(result.current.usuarios.find((u) => u._uuid === 'u-1')?.rol).toBe('Administrador')

    await act(async () => {
      await result.current.remove('u-1')
    })
    expect(result.current.usuarios.map((u) => u.correo)).toEqual(['ana@finca.co'])

    // one invitation, one edit of Luis folded into... no: the edit and the
    // delete are separate resources/methods, so three actions wait
    expect((await fake.pending_actions.toArray()).map((a) => `${a.method} ${a.module}`)).toEqual([
      'POST Usuarios',
      'PATCH Usuarios',
      'DELETE Usuarios',
    ])
  })

  it('back online: replays in order, the real id replaces the placeholder, the list is reloaded', async () => {
    const { result } = renderHook(() => useUsuarios())
    await waitFor(() => expect(result.current.usuarios).toHaveLength(1))
    await act(async () => {
      await result.current.invite(ANA)
    })
    const placeholder = result.current.usuarios.find((u) => u.correo === 'ana@finca.co')!._uuid
    // the new user gets its access resent, and a permission, before it exists on the server
    await act(async () => {
      await sendResetPassword(placeholder)
    })
    expect(await fake.pending_actions.count()).toBe(2)

    network = true
    answers['POST /api/v1/auth/users/'] = () =>
      json(
        {
          user: {
            id: 'real-7',
            code: 'USR-007',
            full_name: 'Ana Gómez',
            role: 'operator',
            email: 'ana@finca.co',
            is_active: true,
          },
          invitation_sent: true,
        },
        201,
      )
    answers['GET /api/v1/auth/users/'] = () =>
      json({
        count: 2,
        next: null,
        results: [
          MAPPED,
          {
            id: 'real-7',
            code: 'USR-007',
            full_name: 'Ana Gómez',
            role: 'operator',
            email: 'ana@finca.co',
            is_active: true,
          },
        ],
      })
    const run = await act(async () => processPendingActions(fetchLive))

    expect(run).toMatchObject({ sent: 2, rejected: 0, remaining: 0 })
    expect(writes().map((s) => `${s.method} ${s.url}`)).toEqual([
      'POST /api/v1/auth/users/',
      'POST /api/v1/auth/users/real-7/reset-password/',
    ])
    expect(seen[0].body).toMatchObject({
      full_name: 'Ana Gómez',
      email: 'ana@finca.co',
      role: 'operator',
    })
    // the screen reloaded from the server: the placeholder is gone, no pending flag
    await waitFor(() =>
      expect(result.current.usuarios.find((u) => u.correo === 'ana@finca.co')?._uuid).toBe(
        'real-7',
      ),
    )
    expect(result.current.usuarios.some((u) => u.pending)).toBe(false)
  })

  it('a refusal on replay lands in the tray with the server message, and the list goes back to the truth', async () => {
    const { result } = renderHook(() => useUsuarios())
    await waitFor(() => expect(result.current.usuarios).toHaveLength(1))
    await act(async () => {
      await result.current.invite(ANA)
    })

    network = true
    answers['POST /api/v1/auth/users/'] = () =>
      json({ detail: 'Ya existe un usuario con ese correo.' }, 400)
    answers['GET /api/v1/auth/users/'] = () => json({ count: 1, next: null, results: [MAPPED] })
    await act(async () => {
      await processPendingActions(fetchLive)
    })

    const [rejection] = await fake.sync_rejections.toArray()
    expect(rejection).toMatchObject({
      model: 'action',
      module: 'Usuarios',
      label: 'Invitar a Ana Gómez',
      message: 'Ya existe un usuario con ese correo.',
    })
    await waitFor(() => expect(result.current.usuarios).toHaveLength(1))
  })

  it('the profile edit is reflected and sent as one PATCH however many times it was saved', async () => {
    await saveGet('/api/v1/auth/users/me/', {
      id: 'u-me',
      full_name: 'Yo',
      phone: '',
      farm_name: '',
    })

    const first = await updateMe({ phone: '300 111' })
    await updateMe({ farm_name: 'La Aurora' })
    expect(first.telefono).toBe('300 111')

    expect(await fake.pending_actions.count()).toBe(1)
    network = true
    await processPendingActions(fetchLive)
    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({
      method: 'PATCH',
      url: '/api/v1/auth/users/me/',
      body: { phone: '300 111', farm_name: 'La Aurora' },
    })
  })
})

describe('Notificaciones offline', () => {
  it('marks read and deletes with the unread count right, and sends both later', async () => {
    await saveGet('/api/v1/notifications/recent/', {
      unread_count: 2,
      notifications: [
        { id: 'n-1', read: false, type: 'animal_created', message: 'a', created_at: 'x' },
        { id: 'n-2', read: false, type: 'animal_created', message: 'b', created_at: 'x' },
      ],
    })
    const { result } = renderHook(() => useNotifications())
    await waitFor(() => expect(result.current.unreadCount).toBe(2))

    await act(async () => {
      await result.current.markRead(['n-1'])
    })
    expect(result.current.unreadCount).toBe(1)
    await act(async () => {
      await result.current.deleteNotification('n-2')
    })
    expect(result.current.notifications.map((n) => n.id)).toEqual(['n-1'])

    network = true
    await processPendingActions(fetchLive)
    expect(writes().map((s) => `${s.method} ${s.url}`)).toEqual([
      'PATCH /api/v1/notifications/n-1/',
      'DELETE /api/v1/notifications/n-2/',
    ])
  })
})

describe('Suscripción offline', () => {
  it('changes the operation type and the sidebar state without a request, then sends it', async () => {
    await saveGet('/api/v1/billing/status/', {
      plan: 'profesional',
      operation_type: 'mixta',
      recent_payments: [],
      has_payment_method: false,
    })
    const { result } = renderHook(() => useBilling())
    await waitFor(() => expect(result.current.data?.operation_type).toBe('mixta'))

    await act(async () => {
      await result.current.updateOperationType('ganadera')
    })

    expect(result.current.data?.operation_type).toBe('ganadera')
    network = true
    await processPendingActions(fetchLive)
    expect(seen[0]).toMatchObject({
      method: 'PATCH',
      url: '/api/v1/billing/status/',
      body: { operation_type: 'ganadera' },
    })
  })

  it('schedules and revokes a cancellation: offline both cancel out, no request at all', async () => {
    await saveGet('/api/v1/billing/status/', { plan: 'profesional' })

    const scheduled = await scheduleCancellation()
    expect(scheduled.cancellation_effective_at).toBeTruthy()
    const revoked = await revokeCancellation()
    expect(revoked.detail).toBeTruthy()

    expect(await fake.pending_actions.count()).toBe(0)
    network = true
    await processPendingActions(fetchLive)
    expect(seen).toHaveLength(0)
  })

  it('a cancellation scheduled offline is sent when the connection returns', async () => {
    await scheduleCancellation()
    network = true
    await processPendingActions(fetchLive)
    expect(seen[0]).toMatchObject({ method: 'POST', url: '/api/v1/billing/cancel/' })
  })
})

describe('Código de referido offline', () => {
  it('is saved on the device, shown at once and sent when the connection returns', async () => {
    await saveGet('/api/v1/billing/status/', {
      plan: 'semilla',
      referral_code: null,
      referral_editable: true,
    })

    const saved = await saveReferralCode(' dani ')

    expect(saved.referral_code).toBe('DANI')
    expect(await readSaved('/api/v1/billing/status/')).toMatchObject({
      referral_code: 'DANI',
      referral_editable: false,
    })
    network = true
    await processPendingActions(fetchLive)
    expect(writes()).toHaveLength(1)
    expect(writes()[0]).toMatchObject({
      method: 'POST',
      url: '/api/v1/billing/referral/',
      body: { referral_code: 'DANI' },
    })
  })
})

describe('Sedes: access offline', () => {
  it('grants and revokes access, reflected at once, and sends both later', async () => {
    await saveGet('/api/v1/facilities/permissions/', {
      results: [{ id: 'p-1', user: 'u-2', facility: 'f-1', created_at: 'x' }],
      next: null,
    })
    const { result } = renderHook(() => useFacilityPermissions())
    await waitFor(() => expect(result.current.permissions).toHaveLength(1))

    await act(async () => {
      await result.current.grant('u-3', 'f-1')
    })
    expect(result.current.permissions).toHaveLength(2)
    await act(async () => {
      await result.current.revoke('p-1')
    })

    network = true
    await processPendingActions(fetchLive)
    expect(writes().map((s) => `${s.method} ${s.url}`)).toEqual([
      'POST /api/v1/facilities/permissions/',
      'DELETE /api/v1/facilities/permissions/p-1/',
    ])
    expect(writes()[0].body).toEqual({ user: 'u-3', facility: 'f-1' })
  })
})

describe('Sedes: your own access', () => {
  it('asks for a full pull when the access that changes is the one of this device user', async () => {
    await saveGet('/api/v1/facilities/permissions/', { results: [], next: null })
    const { result } = renderHook(() => useFacilityPermissions())
    await waitFor(() => expect(result.current.loading).toBe(false))

    await act(async () => {
      await result.current.grant('u-me', 'f-1')
    })

    expect(await fake.sync_meta.get('full_pull')).toMatchObject({ last_sync: null })
  })
})

describe('Exportaciones offline', () => {
  it('saves the request, and an approval seen earlier lets the CSV be downloaded and consumed later', async () => {
    const request = await requestExport('animales', 12)
    expect(request.queued).toBe(true)
    expect(isTempId(request.id)).toBe(true)

    // an approval seen while online is remembered for this user
    network = true
    answers['GET /api/v1/exports/check/?module=cultivos'] = () =>
      json({ approved: true, id: 'exp-9' })
    expect(await checkExportApproval('cultivos')).toEqual({ approved: true, id: 'exp-9' })

    network = false
    expect(await checkExportApproval('cultivos')).toEqual({ approved: true, id: 'exp-9' })
    await consumeExportApproval('exp-9')
    // used up on this device at once
    expect(await checkExportApproval('cultivos')).toEqual({ approved: false, id: null })

    network = true
    await processPendingActions(fetchLive)
    expect(seen.filter((s) => s.method !== 'GET').map((s) => `${s.method} ${s.url}`)).toEqual([
      'POST /api/v1/exports/request/',
      'POST /api/v1/exports/exp-9/consume/',
    ])
  })
})

describe('what stays online-only', () => {
  it('records of the synced models and payments still fail with the offline error, never queued', async () => {
    await expect(
      fetchWithAuth('/api/v1/animals/', { method: 'POST', body: '{}' }),
    ).rejects.toMatchObject({ name: 'OfflineError' })
    await expect(
      fetchWithAuth('/api/v1/billing/payment-method/', { method: 'POST', body: '{}' }),
    ).rejects.toMatchObject({ name: 'OfflineError' })
    expect(await fake.pending_actions.count()).toBe(0)
  })
})

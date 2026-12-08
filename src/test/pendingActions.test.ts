import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { db } from '@/lib/db'
import { OfflineError } from '@/lib/apiCache'
import {
  DATA_SYNCED,
  MAX_SERVER_ATTEMPTS,
  backoffMs,
  isQueueable,
  isTempId,
  processPendingActions,
  queueOfflineWrite,
  retryActionsNow,
  wasQueued,
} from '@/lib/pendingActions'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

async function putCache(key: string, body: unknown) {
  await fake.api_cache.put({ key, body: JSON.stringify(body), cached_at: 'then' })
}

async function readCache(key: string) {
  const row = await fake.api_cache.get(key)
  return row ? JSON.parse(String(row.body)) : undefined
}

function post(url: string, body: unknown) {
  return queueOfflineWrite(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

function patch(url: string, body: unknown) {
  return queueOfflineWrite(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

beforeEach(() => resetFakeDb(fake))
afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('what is queued', () => {
  it('queues the writes that are not records of a synced model', () => {
    for (const [method, url] of [
      ['POST', '/api/v1/auth/users/'],
      ['PATCH', '/api/v1/auth/users/u-1/'],
      ['DELETE', '/api/v1/auth/users/u-1/'],
      ['POST', '/api/v1/auth/users/u-1/reset-password/'],
      ['PATCH', '/api/v1/auth/users/me/'],
      ['POST', '/api/v1/facilities/permissions/'],
      ['DELETE', '/api/v1/facilities/permissions/p-1/'],
      ['PATCH', '/api/v1/billing/status/'],
      ['POST', '/api/v1/billing/cancel/'],
      ['DELETE', '/api/v1/billing/cancel/'],
      ['POST', '/api/v1/billing/referral/'],
      ['PATCH', '/api/v1/notifications/n-1/'],
      ['POST', '/api/v1/notifications/read/'],
      ['DELETE', '/api/v1/notifications/n-1/'],
      ['POST', '/api/v1/notifications/log-csv/'],
      ['POST', '/api/v1/exports/request/'],
      ['PATCH', '/api/v1/exports/e-1/approve/'],
      ['PATCH', '/api/v1/exports/e-1/reject/'],
      ['POST', '/api/v1/exports/e-1/consume/'],
      ['DELETE', '/api/v1/inventory/movements/m-1/'],
      ['POST', '/api/v1/inventory/movements/m-1/reverse/'],
    ]) {
      expect(isQueueable(url, method), `${method} ${url}`).toBe(true)
    }
  })

  it('leaves out the records of the synced models, the session and the payments', async () => {
    for (const [method, url] of [
      ['POST', '/api/v1/animals/'],
      ['PATCH', '/api/v1/crops/c-1/'],
      ['DELETE', '/api/v1/facilities/f-1/'],
      ['PUT', '/api/v1/finance/purchases/p-1/'],
      ['POST', '/api/v1/sync/'],
      ['POST', '/api/v1/auth/login/'],
      ['POST', '/api/v1/billing/payment-method/'],
      ['DELETE', '/api/v1/billing/payment-method/'],
      ['POST', '/api/v1/billing/activate/'],
      ['GET', '/api/v1/auth/users/'],
    ]) {
      expect(isQueueable(url, method), `${method} ${url}`).toBe(false)
    }
    await expect(post('/api/v1/animals/', {})).rejects.toBeInstanceOf(OfflineError)
    expect(await fake.pending_actions.count()).toBe(0)
  })
})

describe('inviting a user offline', () => {
  it('answers as accepted with a placeholder user and keeps the request', async () => {
    const res = await post('/api/v1/auth/users/', {
      full_name: 'Ana Gómez',
      email: 'ana@finca.co',
      role: 'operator',
    })

    expect(res.status).toBe(202)
    expect(wasQueued(res)).toBe(true)
    const body = await res.json()
    expect(isTempId(body.user.id)).toBe(true)
    expect(body.user).toMatchObject({ full_name: 'Ana Gómez', _pending: true })
    expect(body.detail).toContain('ana@finca.co')
    const [action] = await fake.pending_actions.toArray()
    expect(action).toMatchObject({
      method: 'POST',
      url: '/api/v1/auth/users/',
      module: 'Usuarios',
      label: 'Invitar a Ana Gómez',
      state: 'pending',
      attempts: 0,
    })
    expect(action.temp_id).toBe(body.user.id)
  })

  it('shows the placeholder in the saved list, flagged as pending', async () => {
    await putCache('/api/v1/auth/users/', { count: 1, results: [{ id: 'u-1', full_name: 'Yo' }] })

    await post('/api/v1/auth/users/', { full_name: 'Ana', email: 'a@x.co', role: 'operator' })

    const list = await readCache('/api/v1/auth/users/')
    expect(list.results).toHaveLength(2)
    expect(list.count).toBe(2)
    expect(list.results[0]).toMatchObject({ full_name: 'Ana', _pending: true })
  })

  it('edits and cancels the pending invitation instead of queueing another request', async () => {
    const created = await (
      await post('/api/v1/auth/users/', { full_name: 'Ana', email: 'a@x.co' })
    ).json()
    const id = created.user.id

    await patch(`/api/v1/auth/users/${id}/`, { role: 'admin' })
    expect(await fake.pending_actions.count()).toBe(1)
    const [action] = await fake.pending_actions.toArray()
    expect(JSON.parse(String(action.body))).toMatchObject({ full_name: 'Ana', role: 'admin' })

    await queueOfflineWrite(`/api/v1/auth/users/${id}/`, { method: 'DELETE' })
    expect(await fake.pending_actions.count()).toBe(0)
  })
})

describe('edits of what exists', () => {
  it('merges an edit into the saved user and answers with it', async () => {
    await putCache('/api/v1/auth/users/', {
      results: [{ id: 'u-1', full_name: 'Luis', role: 'operator', is_active: true }],
    })

    const res = await patch('/api/v1/auth/users/u-1/', { role: 'admin' })

    expect(await res.json()).toMatchObject({ id: 'u-1', full_name: 'Luis', role: 'admin' })
    const list = await readCache('/api/v1/auth/users/')
    expect(list.results[0]).toMatchObject({ role: 'admin', _pending: true })
  })

  it('keeps one action per resource: the newer edit merges into the pending one', async () => {
    await patch('/api/v1/auth/users/u-1/', { role: 'admin' })
    await patch('/api/v1/auth/users/u-1/', { is_active: false })

    const actions = await fake.pending_actions.toArray()
    expect(actions).toHaveLength(1)
    expect(JSON.parse(String(actions[0].body))).toEqual({ role: 'admin', is_active: false })
  })

  it('removes a deleted user from the saved list', async () => {
    await putCache('/api/v1/auth/users/', { results: [{ id: 'u-1' }, { id: 'u-2' }] })

    const res = await queueOfflineWrite('/api/v1/auth/users/u-1/', { method: 'DELETE' })

    expect(res.status).toBe(204)
    expect((await readCache('/api/v1/auth/users/')).results).toEqual([{ id: 'u-2' }])
  })

  it('updates the profile in the saved answer of /me/', async () => {
    await putCache('/api/v1/auth/users/me/', { id: 'u-9', full_name: 'Yo', phone: '' })

    const res = await patch('/api/v1/auth/users/me/', { phone: '3001234567' })

    expect(await res.json()).toMatchObject({ id: 'u-9', phone: '3001234567' })
    expect(await readCache('/api/v1/auth/users/me/')).toMatchObject({ phone: '3001234567' })
  })

  it('queues the resend of an access once however many times it is asked', async () => {
    await putCache('/api/v1/auth/users/', { results: [{ id: 'u-1', full_name: 'Luis' }] })
    await queueOfflineWrite('/api/v1/auth/users/u-1/reset-password/', { method: 'POST' })
    await queueOfflineWrite('/api/v1/auth/users/u-1/reset-password/', { method: 'POST' })

    const actions = await fake.pending_actions.toArray()
    expect(actions).toHaveLength(1)
    expect(actions[0].label).toBe('Reenviar acceso a Luis')
  })
})

describe('facility access, subscription and notifications', () => {
  it('shows a granted access and a revoked one in the saved list', async () => {
    await putCache('/api/v1/facilities/permissions/', {
      results: [{ id: 'p-1', user: 'u-1', facility: 'f-1' }],
    })

    const grant = await (
      await post('/api/v1/facilities/permissions/', { user: 'u-2', facility: 'f-1' })
    ).json()
    expect(isTempId(grant.id)).toBe(true)
    await queueOfflineWrite('/api/v1/facilities/permissions/p-1/', { method: 'DELETE' })

    const list = await readCache('/api/v1/facilities/permissions/')
    expect(list.results.map((r: { id: string }) => r.id)).toEqual([grant.id])
  })

  it('changes the operation type in the saved status and in the status cache', async () => {
    const claims = btoa(JSON.stringify({ user_id: 'u-1', tenant_id: 't-1' }))
    localStorage.setItem('tc_access', `h.${claims}.s`)
    localStorage.setItem(
      'tc_status_cache',
      JSON.stringify({ owner: 't-1:u-1', status: { plan: 'semilla', operation_type: 'mixta' } }),
    )
    await putCache('/api/v1/billing/status/', { plan: 'semilla', operation_type: 'mixta' })

    const res = await patch('/api/v1/billing/status/', { operation_type: 'ganadera' })

    expect((await res.json()).operation_type).toBe('ganadera')
    expect(await readCache('/api/v1/billing/status/')).toMatchObject({ operation_type: 'ganadera' })
    expect(JSON.parse(localStorage.getItem('tc_status_cache')!).status.operation_type).toBe(
      'ganadera',
    )
  })

  it('schedules a cancellation and cancels it out when it is revoked before it was sent', async () => {
    await putCache('/api/v1/billing/status/', { plan: 'profesional' })

    const res = await post('/api/v1/billing/cancel/', {})
    const body = await res.json()
    expect(body.cancellation_effective_at).toBeTruthy()
    expect((await readCache('/api/v1/billing/status/')).cancellation_requested_at).toBeTruthy()

    await queueOfflineWrite('/api/v1/billing/cancel/', { method: 'DELETE' })

    const actions = await fake.pending_actions.toArray()
    // Scheduled and revoked before either was sent: nothing is left to send.
    expect(actions).toHaveLength(0)
    expect((await readCache('/api/v1/billing/status/')).cancellation_requested_at).toBeNull()
  })

  it('marks notifications read in every saved list and recounts the unread ones', async () => {
    await putCache('/api/v1/notifications/recent/', {
      unread_count: 2,
      notifications: [
        { id: 'n-1', read: false },
        { id: 'n-2', read: false },
      ],
    })

    await patch('/api/v1/notifications/n-1/', {})
    let saved = await readCache('/api/v1/notifications/recent/')
    expect(saved.unread_count).toBe(1)
    expect(saved.notifications[0].read).toBe(true)

    await post('/api/v1/notifications/read/', {})
    saved = await readCache('/api/v1/notifications/recent/')
    expect(saved.unread_count).toBe(0)
  })

  it('removes a deleted notification from the saved lists', async () => {
    await putCache('/api/v1/notifications/recent/', {
      unread_count: 1,
      notifications: [
        { id: 'n-1', read: false },
        { id: 'n-2', read: true },
      ],
    })

    await queueOfflineWrite('/api/v1/notifications/n-1/', { method: 'DELETE' })

    const saved = await readCache('/api/v1/notifications/recent/')
    expect(saved.notifications).toHaveLength(1)
    expect(saved.unread_count).toBe(0)
  })

  it('saves an export request with a placeholder id the page can show', async () => {
    const res = await post('/api/v1/exports/request/', { module: 'animales', row_count: 12 })
    const body = await res.json()
    expect(isTempId(body.id)).toBe(true)
    const [action] = await fake.pending_actions.toArray()
    expect(action.label).toBe('Solicitar exportar animales')
  })

  it('never queues a password change: the new password must not wait in IndexedDB', async () => {
    expect(isQueueable('/api/v1/auth/users/me/change-password/', 'POST')).toBe(false)
    await expect(
      post('/api/v1/auth/users/me/change-password/', {
        current_password: 'old',
        new_password: 'new',
      }),
    ).rejects.toBeInstanceOf(OfflineError)
    expect(await fake.pending_actions.toArray()).toHaveLength(0)
  })
})

describe('processPendingActions', () => {
  const send = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
  beforeEach(() => send.mockReset())

  async function addAction(over: Record<string, unknown> = {}) {
    return fake.pending_actions.add({
      method: 'POST',
      url: '/api/v1/x/',
      body: '{"a":1}',
      label: 'Hacer x',
      module: 'Módulo',
      dedupe_key: null,
      created_at: new Date().toISOString(),
      attempts: 0,
      next_attempt_at: null,
      last_error: null,
      state: 'pending',
      temp_id: null,
      ...over,
    })
  }

  it('sends the actions in order, removes the ones that went and announces it', async () => {
    await addAction({ url: '/api/v1/a/' })
    await addAction({ url: '/api/v1/b/' })
    send.mockResolvedValue(json({ ok: true }))
    const synced = vi.fn()
    window.addEventListener(DATA_SYNCED, synced)

    const result = await processPendingActions(send)

    expect(send.mock.calls.map((c) => c[0])).toEqual(['/api/v1/a/', '/api/v1/b/'])
    expect(result).toMatchObject({ sent: 2, rejected: 0, remaining: 0 })
    expect(await fake.pending_actions.count()).toBe(0)
    expect(synced).toHaveBeenCalledTimes(1)
    window.removeEventListener(DATA_SYNCED, synced)
  })

  it('stops at the first one that cannot reach the server and keeps the rest in order', async () => {
    await addAction({ url: '/api/v1/a/' })
    await addAction({ url: '/api/v1/b/' })
    // A plain function: the runner must treat a rejection with a TypeError as
    // "no answer", whatever spy sits in front of it.
    let calls = 0
    const offline = async () => {
      calls++
      throw new TypeError('Failed to fetch')
    }

    const result = await processPendingActions(offline)

    expect(calls).toBe(1)
    expect(result).toMatchObject({ sent: 0, remaining: 2 })
    const [first] = await fake.pending_actions.toArray()
    // the browser said it was online: the request may have reached the server
    expect(first.state).toBe('sending')
    expect(first.next_attempt_at).toBeTruthy()
  })

  it('a failure with the browser offline means the request never left: no ambiguity', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    await addAction()

    await processPendingActions(async () => {
      throw new TypeError('Failed to fetch')
    })

    expect((await fake.pending_actions.toArray())[0].state).toBe('pending')
  })

  it('waits out a backoff and tries again once it is cleared', async () => {
    await addAction({ next_attempt_at: new Date(Date.now() + 60_000).toISOString() })
    send.mockResolvedValue(json({}))

    await processPendingActions(send)
    expect(send).not.toHaveBeenCalled()

    await retryActionsNow()
    await processPendingActions(send)
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('retries a 5xx later with a longer wait each time and gives up with a readable refusal', async () => {
    const id = await addAction()
    send.mockResolvedValue(json({ detail: 'boom' }, 503))

    await processPendingActions(send)
    const once = await fake.pending_actions.get(id)
    expect(once).toMatchObject({ attempts: 1, state: 'pending' })
    expect(once!.next_attempt_at).toBeTruthy()

    for (let i = 1; i < MAX_SERVER_ATTEMPTS; i++) {
      await retryActionsNow()
      await processPendingActions(send)
    }

    expect(await fake.pending_actions.count()).toBe(0)
    const [rejection] = await fake.sync_rejections.toArray()
    expect(rejection).toMatchObject({ model: 'action', label: 'Hacer x', module: 'Módulo' })
    expect(String(rejection.message)).toContain('varios intentos')
  })

  it('turns a 4xx into a refusal with the server message and goes on with the next action', async () => {
    const first = await addAction({ url: '/api/v1/a/', label: 'Primera' })
    await addAction({ url: '/api/v1/b/' })
    send
      .mockResolvedValueOnce(json({ detail: 'Ya existe un usuario con ese correo.' }, 400))
      .mockResolvedValueOnce(json({}))

    const result = await processPendingActions(send)

    expect(result).toMatchObject({ sent: 1, rejected: 1, remaining: 0 })
    const rejection = await fake.sync_rejections.get(`action:${first}`)
    expect(rejection).toMatchObject({
      model: 'action',
      label: 'Primera',
      message: 'Ya existe un usuario con ese correo.',
    })
  })

  it('a resend whose email failed (400 invitation_email_failed) is a refusal with the server message, not a retry', async () => {
    const id = await addAction({
      url: '/api/v1/auth/users/u-1/reset-password/',
      label: 'Reenviar acceso',
    })
    const detail = 'No pudimos enviar el correo. Intenta de nuevo en unos minutos.'
    send.mockResolvedValueOnce(
      json({ detail, code: 'invitation_email_failed', invitation_sent: false }, 400),
    )

    const result = await processPendingActions(send)

    expect(result).toMatchObject({ sent: 0, rejected: 1, remaining: 0 })
    expect(send).toHaveBeenCalledTimes(1)
    expect(await fake.sync_rejections.get(`action:${id}`)).toMatchObject({ message: detail })
  })

  it('keeps everything queued when the session cannot be renewed', async () => {
    await addAction()
    send.mockResolvedValue(json({ detail: 'x' }, 401))

    const result = await processPendingActions(send)

    expect(result.remaining).toBe(1)
    expect(await fake.sync_rejections.count()).toBe(0)
  })

  it('keeps everything queued, and says why, for an account that is read-only', async () => {
    await addAction()
    send.mockResolvedValue(json({ detail: 'Solo lectura', billing_status: 'past_due' }, 403))

    const result = await processPendingActions(send)

    expect(result).toMatchObject({ readOnly: true, remaining: 1 })
    expect(await fake.sync_rejections.count()).toBe(0)
  })

  it('a read-only account still sends its export flow, past the writes that wait', async () => {
    await addAction({ url: '/api/v1/auth/users/' })
    await addAction({ url: '/api/v1/exports/request/' })
    await addAction({ url: '/api/v1/auth/users/u-1/', method: 'PATCH' })
    await addAction({ url: '/api/v1/exports/e-1/consume/' })
    send.mockImplementation(async (url) =>
      String(url).includes('/exports/')
        ? json({ ok: true })
        : json({ detail: 'Solo lectura', billing_status: 'past_due' }, 403),
    )

    const result = await processPendingActions(send)

    // The second write of another module is not even tried: the account is read-only.
    expect(send.mock.calls.map((c) => c[0])).toEqual([
      '/api/v1/auth/users/',
      '/api/v1/exports/request/',
      '/api/v1/exports/e-1/consume/',
    ])
    expect(result).toMatchObject({ readOnly: true, sent: 2, remaining: 2 })
    const left = await fake.pending_actions.toArray()
    expect(left.map((a) => a.url)).toEqual(['/api/v1/auth/users/', '/api/v1/auth/users/u-1/'])
    expect(left.every((a) => a.state === 'pending')).toBe(true)
    expect(await fake.sync_rejections.count()).toBe(0)
  })

  it('stops for good when the export itself is refused as read-only (a trial that ended)', async () => {
    await addAction({ url: '/api/v1/exports/request/' })
    await addAction({ url: '/api/v1/exports/e-1/consume/' })
    send.mockResolvedValue(json({ detail: 'Solo lectura', billing_status: 'trial' }, 403))

    const result = await processPendingActions(send)

    expect(send).toHaveBeenCalledTimes(1)
    expect(result).toMatchObject({ readOnly: true, remaining: 2 })
    expect(await fake.sync_rejections.count()).toBe(0)
  })

  it('a role refusal (403 without billing status) is a final answer', async () => {
    await addAction()
    send.mockResolvedValue(json({ detail: 'No tienes permiso.' }, 403))

    await processPendingActions(send)

    expect(await fake.pending_actions.count()).toBe(0)
    expect((await fake.sync_rejections.toArray())[0].message).toBe('No tienes permiso.')
  })

  it('treats a delete of something already gone as done, without a refusal', async () => {
    await addAction({ method: 'DELETE', body: null })
    send.mockResolvedValue(json({ detail: 'No encontrado.' }, 404))

    const result = await processPendingActions(send)

    expect(result).toMatchObject({ sent: 1, rejected: 0 })
    expect(await fake.sync_rejections.count()).toBe(0)
  })

  it('does not duplicate a creation whose answer was lost: "already exists" counts as done', async () => {
    await addAction({ state: 'sending' })
    send.mockResolvedValue(json({ detail: 'Ya existe un usuario con este correo.' }, 400))

    const result = await processPendingActions(send)

    expect(result).toMatchObject({ sent: 1, rejected: 0 })
    expect(await fake.sync_rejections.count()).toBe(0)
  })

  it('but the same answer to a creation that was never sent is a real refusal', async () => {
    await addAction({ state: 'pending' })
    send.mockResolvedValue(json({ detail: 'Ya existe un usuario con este correo.' }, 400))

    const result = await processPendingActions(send)

    expect(result).toMatchObject({ sent: 0, rejected: 1 })
  })

  it('puts the real id in the actions that wait on a placeholder', async () => {
    await addAction({ url: '/api/v1/auth/users/', temp_id: 'tmp-1' })
    await addAction({
      url: '/api/v1/facilities/permissions/',
      body: JSON.stringify({ user: 'tmp-1', facility: 'f-1' }),
    })
    await addAction({ url: '/api/v1/auth/users/tmp-1/reset-password/', body: null })
    send.mockResolvedValueOnce(json({ user: { id: 'real-9' } }, 201)).mockResolvedValue(json({}))

    await processPendingActions(send)

    expect(send.mock.calls[1][0]).toBe('/api/v1/facilities/permissions/')
    expect(JSON.parse(String(send.mock.calls[1][1]?.body))).toEqual({
      user: 'real-9',
      facility: 'f-1',
    })
    expect(send.mock.calls[2][0]).toBe('/api/v1/auth/users/real-9/reset-password/')
  })

  it('runs one at a time: a second call while one is running sends nothing', async () => {
    await addAction()
    let calls = 0
    let release: (r: Response) => void = () => {}
    const slow = () => {
      calls++
      return new Promise<Response>((resolve) => {
        release = resolve
      })
    }

    const first = processPendingActions(slow)
    while (calls === 0) await new Promise((r) => setTimeout(r, 5))
    const second = await processPendingActions(slow)
    expect(second.sent).toBe(0)
    expect(calls).toBe(1)

    release(json({}))
    expect((await first).sent).toBe(1)
  })

  it('clears an earlier refusal of the same action when it finally goes through', async () => {
    const id = await addAction()
    await fake.sync_rejections.put({
      id: `action:${id}`,
      model: 'action',
      record_id: String(id),
      message: 'x',
    })
    send.mockResolvedValue(json({}))

    await processPendingActions(send)

    expect(await fake.sync_rejections.get(`action:${id}`)).toBeUndefined()
  })
})

describe('backoffMs', () => {
  it('doubles from 5 seconds and stops at 10 minutes', () => {
    expect([1, 2, 3, 4].map(backoffMs)).toEqual([5_000, 10_000, 20_000, 40_000])
    expect(backoffMs(50)).toBe(600_000)
  })
})

describe('notification preferences offline', () => {
  it('queues the PATCH, merges it into the saved answer and is not read as a notification id', async () => {
    const url = '/api/v1/notifications/preferences/'
    await putCache(url, {
      whatsapp_enabled: false,
      whatsapp_categories: ['stock'],
      phone_masked: '+57 ******4567',
    })

    const res = await queueOfflineWrite(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ whatsapp_enabled: true }),
    })

    expect(res.status).toBe(202)
    expect(wasQueued(res)).toBe(true)
    expect(await readCache(url)).toMatchObject({
      whatsapp_enabled: true,
      phone_masked: '+57 ******4567',
      _pending: true,
    })
    const [action] = await fake.pending_actions.toArray()
    expect(action).toMatchObject({ method: 'PATCH', url, module: 'Notificaciones' })
    expect(action.label).toBe('Guardar tus preferencias de aviso')
  })
})

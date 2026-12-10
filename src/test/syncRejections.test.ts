import { describe, it, expect, vi, beforeEach } from 'vitest'

// A change the server refuses in a push of /sync/ is undone on the device and
// kept, with the reason, where the user can see it.
vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())
vi.mock('@/services/auth', () => ({ getStoredToken: () => null }))

import { db } from '@/lib/db'
import { addToOutbox } from '@/lib/outbox'
import { pullFromServer, pushToServer, syncAll } from '@/lib/sync'
import { jsonResponse, resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

const FIELD_SUMMARY =
  'Hay errores en los campos enviados. Revisa la información e intenta de nuevo.'

function answer(body: Record<string, unknown>) {
  return vi.fn(async (_url: string, init?: RequestInit) =>
    init?.method === 'POST'
      ? jsonResponse(200, { accepted: [], conflicts: [], rejected: [], ...body })
      : jsonResponse(200, {
          server_timestamp: '2026-09-29T12:00:00.000000+00:00',
          animals: [],
          supplies: [],
          tools: [],
          production_batches: [],
          vaccine_records: [],
        }),
  )
}

beforeEach(() => {
  resetFakeDb(fake)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('a refused push', () => {
  it('keeps the field message, the record it names and what was attempted', async () => {
    await fake.animals.put({ id: 'a1', name: 'Lola', code: 'A-7', weight: 300, version: 2 })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', weight: -5 })

    await pushToServer(
      answer({
        rejected: [
          {
            model: 'animals',
            id: 'a1',
            detail: FIELD_SUMMARY,
            errors: { weight: ['El peso no puede ser negativo.'] },
            record: { id: 'a1', name: 'Lola', code: 'A-7', weight: 300, version: 2 },
          },
        ],
      }),
    )

    expect(await fake.sync_rejections.get('animals:a1')).toMatchObject({
      model: 'animals',
      record_id: 'a1',
      operation: 'update',
      label: 'Lola (A-7)',
      message: 'El peso no puede ser negativo.',
      rejected_at: expect.any(String),
    })
    // The change itself is still undone, as before.
    expect(await fake.animals.get('a1')).toMatchObject({ weight: 300, _dirty: false })
    expect(await fake.outbox.count()).toBe(0)
  })

  it('reads detail when the errors carry context, not messages', async () => {
    await fake.production_batches.put({ id: 'b1', batch_code: 'LCH-1', version: 1 })
    await addToOutbox('production_batches', 'create', 'b1', { id: 'b1', batch_code: 'LCH-1' })
    const detail =
      'Stock insuficiente para uno o más insumos requeridos en el lote. ' +
      'Revisa las cantidades disponibles antes de registrar la producción.'

    await pushToServer(
      answer({
        rejected: [
          {
            model: 'production_batches',
            id: 'b1',
            detail,
            errors: {
              insufficient_supplies: [
                { supply_id: 's1', supply_name: 'Urea', available: 2, requested: 5 },
              ],
            },
            record: null,
          },
        ],
      }),
    )

    expect(await fake.sync_rejections.get('production_batches:b1')).toMatchObject({
      operation: 'create',
      label: 'LCH-1',
      message: detail,
    })
  })

  it('reads detail for a refusal about the write itself, and names a record it no longer has', async () => {
    await fake.tools.put({ id: 't1', name: 'Guadaña', version: 1 })
    await addToOutbox('tools', 'create', 't1', { id: 't1', name: 'Guadaña' })

    await pushToServer(
      answer({
        rejected: [
          {
            model: 'tools',
            id: 't1',
            detail: 'Este módulo no está disponible en tu plan.',
            record: null,
          },
        ],
      }),
    )

    // The refused creation is gone from the table; its notice still says which.
    expect(await fake.tools.get('t1')).toBeUndefined()
    expect(await fake.sync_rejections.get('tools:t1')).toMatchObject({
      label: 'Guadaña',
      message: 'Este módulo no está disponible en tu plan.',
    })
  })

  it('keeps one notice per record, the latest', async () => {
    await fake.animals.put({ id: 'a1', name: 'Lola', version: 2 })
    const refuse = (message: string) =>
      answer({
        rejected: [
          {
            model: 'animals',
            id: 'a1',
            detail: FIELD_SUMMARY,
            errors: { name: [message] },
            record: { id: 'a1', name: 'Lola', version: 2 },
          },
        ],
      })

    await addToOutbox('animals', 'update', 'a1', { id: 'a1', name: '' })
    await pushToServer(refuse('Este campo no puede estar vacío.'))
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', name: 'x'.repeat(300) })
    await pushToServer(refuse('Asegúrate de que este campo no tenga más de 100 caracteres.'))

    const all = await fake.sync_rejections.toArray()
    expect(all).toHaveLength(1)
    expect(all[0]).toMatchObject({
      message: 'Asegúrate de que este campo no tenga más de 100 caracteres.',
    })
  })

  it('is cleared once the record syncs', async () => {
    await fake.animals.put({ id: 'a1', name: 'Lola', version: 2 })
    await fake.sync_rejections.put({
      id: 'animals:a1',
      model: 'animals',
      record_id: 'a1',
      operation: 'update',
      label: 'Lola',
      message: 'El peso no puede ser negativo.',
      rejected_at: '2026-09-29T10:00:00.000Z',
    })
    await fake.sync_rejections.put({
      id: 'animals:a2',
      model: 'animals',
      record_id: 'a2',
      operation: 'update',
      label: 'Otra',
      message: 'Tu rol no te permite crear ni editar registros.',
      rejected_at: '2026-09-29T10:00:00.000Z',
    })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', weight: 310 })

    await pushToServer(answer({ accepted: ['a1'] }))

    expect(await fake.sync_rejections.get('animals:a1')).toBeUndefined()
    expect(await fake.sync_rejections.get('animals:a2')).toBeDefined()
  })

  it('asks for a full pull when an edit comes back without the server copy', async () => {
    await fake.animals.put({ id: 'a1', name: 'Lola', version: 2 })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', name: 'Lolita' })
    await fake.sync_meta.put({ id: 'full_pull', last_sync: '2026-09-29T11:00:00.000Z' })

    await pushToServer(
      answer({
        rejected: [
          {
            model: 'animals',
            id: 'a1',
            detail: 'No tienes acceso a la sede de este registro.',
            record: null,
          },
        ],
      }),
    )

    expect(await fake.animals.get('a1')).toBeUndefined()
    expect(await fake.sync_meta.get('full_pull')).toMatchObject({ last_sync: null })
  })

  it('does not ask for one when what came back is a refused creation', async () => {
    await fake.animals.put({ id: 'n1', name: 'Nueva', version: 1 })
    await addToOutbox('animals', 'create', 'n1', { id: 'n1', name: 'Nueva' })
    await fake.sync_meta.put({ id: 'full_pull', last_sync: '2026-09-29T11:00:00.000Z' })

    await pushToServer(
      answer({
        rejected: [
          {
            model: 'animals',
            id: 'n1',
            detail: 'Tu rol no te permite crear ni editar registros.',
            record: null,
          },
        ],
      }),
    )

    expect(await fake.sync_meta.get('full_pull')).toMatchObject({
      last_sync: '2026-09-29T11:00:00.000Z',
    })
  })

  it('leaves a sync without refusals with nothing to show', async () => {
    await fake.animals.put({ id: 'a1', name: 'Lola', version: 2 })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', name: 'Lolita' })

    const result = await syncAll(answer({ accepted: ['a1'] }))

    expect(result).toMatchObject({ success: true, pushed: 1, rejected: 0 })
    expect(await fake.sync_rejections.count()).toBe(0)
  })
})

describe('a version conflict the server wins', () => {
  const server = { id: 'a1', name: 'Lola', code: 'A-7', weight: 310, version: 5, deleted_at: null }

  it('reports the offline edit that was dropped, with the server copy on screen', async () => {
    await fake.animals.put({ id: 'a1', name: 'Lola', code: 'A-7', weight: 300, version: 2 })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', weight: 450, version: 2 })

    await pushToServer(answer({ conflicts: [server] }))

    expect(await fake.sync_rejections.get('animals:a1')).toMatchObject({
      model: 'animals',
      operation: 'update',
      label: 'Lola (A-7)',
      message: expect.stringContaining('otra persona cambió este registro'),
    })
    expect(await fake.animals.get('a1')).toMatchObject({ weight: 310, version: 5 })
    expect(await fake.outbox.count()).toBe(0)
  })

  it('says nothing when the server copy already holds the same values', async () => {
    await fake.animals.put({ id: 'a1', name: 'Lola', code: 'A-7', weight: 300, version: 2 })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', weight: '310.00', version: 2 })

    await pushToServer(answer({ conflicts: [server] }))

    expect(await fake.sync_rejections.toArray()).toEqual([])
  })

  it('says nothing for a creation the server already had, nor for a delete it also has', async () => {
    await fake.animals.put({ id: 'a1', name: 'Lola', code: 'A-7', version: 1 })
    await addToOutbox('animals', 'create', 'a1', { id: 'a1', name: 'Lola' })
    await pushToServer(answer({ conflicts: [server] }))
    expect(await fake.sync_rejections.toArray()).toEqual([])

    await addToOutbox('animals', 'delete', 'a1', { id: 'a1', version: 5 })
    await pushToServer(answer({ conflicts: [{ ...server, deleted_at: '2026-10-01T00:00:00Z' }] }))
    expect(await fake.sync_rejections.toArray()).toEqual([])
  })

  it('reports an edit lost to a record another person deleted', async () => {
    await fake.animals.put({ id: 'a1', name: 'Lola', code: 'A-7', weight: 300, version: 2 })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', weight: 450, version: 2 })

    await pushToServer(answer({ conflicts: [{ ...server, deleted_at: '2026-10-01T00:00:00Z' }] }))

    expect(await fake.sync_rejections.get('animals:a1')).toMatchObject({
      message: expect.stringContaining('eliminó este registro'),
    })
  })

  it('does not report a relative stock adjustment, which the server applies on its own stock', async () => {
    await fake.supplies.put({ id: 's1', name: 'Sal', quantity: 10, version: 2 })
    await addToOutbox('supplies', 'update', 's1', {
      id: 's1',
      quantity: 7,
      quantity_base: 10,
      adjustment_id: 'adj-1',
      version: 2,
    })

    await pushToServer(
      answer({
        conflicts: [{ id: 's1', name: 'Sal', quantity: 12, version: 5, deleted_at: null }],
      }),
    )

    expect(await fake.sync_rejections.toArray()).toEqual([])
  })

  it('reports it too when the pull finds the newer server version first', async () => {
    await fake.animals.put({ id: 'a1', name: 'Lola', code: 'A-7', weight: 300, version: 2 })
    await addToOutbox('animals', 'update', 'a1', { id: 'a1', weight: 450, version: 2 })
    const fetch = vi.fn(async () =>
      jsonResponse(200, {
        server_timestamp: '2026-09-29T12:00:00.000000+00:00',
        animals: [server],
        supplies: [],
        tools: [],
        production_batches: [],
        vaccine_records: [],
      }),
    )

    await pullFromServer(fetch)

    expect(await fake.sync_rejections.get('animals:a1')).toMatchObject({ operation: 'update' })
    expect(await fake.animals.get('a1')).toMatchObject({ weight: 310 })
  })
})

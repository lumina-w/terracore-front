import { describe, it, expect, vi, beforeEach } from 'vitest'

const fetchWithAuth = vi.hoisted(() => vi.fn())
vi.mock('@/services/auth', () => ({ fetchWithAuth }))

import { logCsvActivity, logCsvImport } from '@/services/csvActivity'

function sentBody(): Record<string, unknown> {
  const [, init] = fetchWithAuth.mock.calls[0] as [string, RequestInit]
  return JSON.parse(init.body as string)
}

describe('logCsvImport', () => {
  beforeEach(() => {
    fetchWithAuth.mockReset().mockResolvedValue({ ok: true })
  })

  it('does not call log-csv when the backend already logged the import', async () => {
    await logCsvImport('animales', { created: 5, activity_logged: true })
    expect(fetchWithAuth).not.toHaveBeenCalled()
  })

  it('sends created, updated and their sum for a client-side import', async () => {
    await logCsvImport('insumos', { created: 7, updated: 3 })
    expect(fetchWithAuth).toHaveBeenCalledTimes(1)
    expect(fetchWithAuth.mock.calls[0][0]).toBe('/api/v1/notifications/log-csv/')
    expect(sentBody()).toEqual({
      action: 'importacion',
      module: 'insumos',
      row_count: 10,
      created: 7,
      updated: 3,
    })
  })

  it('sends updated 0 when the import only creates (herramientas, producción)', async () => {
    await logCsvImport('herramientas', { created: 4 })
    expect(sentBody()).toMatchObject({ row_count: 4, created: 4, updated: 0 })
  })

  it('logs nothing for an import that wrote no rows', async () => {
    await logCsvImport('produccion', { created: 0 })
    expect(fetchWithAuth).not.toHaveBeenCalled()
  })

  it('leaves a backend-logged module alone when there is no response to read', async () => {
    await logCsvImport('salud', null)
    expect(fetchWithAuth).not.toHaveBeenCalled()
  })

  it('still logs a backend-logged module whose answer did not say activity_logged', async () => {
    await logCsvImport('animales', { created: 2 })
    expect(sentBody()).toMatchObject({ module: 'animales', created: 2 })
  })

  it('swallows a failure of the log call', async () => {
    fetchWithAuth.mockImplementation(async () => {
      throw new Error('offline')
    })
    await expect(logCsvImport('insumos', { created: 1 })).resolves.toBeUndefined()
  })
})

describe('logCsvActivity', () => {
  beforeEach(() => {
    fetchWithAuth.mockReset().mockResolvedValue({ ok: true })
  })

  it('does not add created/updated to an export', async () => {
    await logCsvActivity('exportacion', 'animales', 20, { created: 1 })
    expect(sentBody()).toEqual({ action: 'exportacion', module: 'animales', row_count: 20 })
  })
})

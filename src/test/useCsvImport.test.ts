import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const showToast = vi.fn()
vi.mock('@/hooks/useToast', () => ({ useToast: () => showToast }))
vi.mock('@/lib/afterImport', () => ({ syncAfterImport: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/lib/importAnimation', () => ({
  finishImportAnimation: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/services/csvActivity', () => ({ logCsvImport: vi.fn().mockResolvedValue(undefined) }))
const addLocations = vi.fn().mockResolvedValue(undefined)
vi.mock('@/hooks/useImportLocations', () => ({ useImportLocations: () => addLocations }))

import { useCsvImport, type CsvImportServiceResult } from '@/hooks/useCsvImport'
import { syncAfterImport } from '@/lib/afterImport'
import { finishImportAnimation } from '@/lib/importAnimation'
import { logCsvImport } from '@/services/csvActivity'

function setup(result: CsvImportServiceResult | Error) {
  const order: string[] = []
  vi.mocked(finishImportAnimation).mockImplementation(async () => void order.push('animation'))
  vi.mocked(syncAfterImport).mockImplementation(async () => void order.push('sync'))
  const close = vi.fn(() => order.push('close'))
  const refresh = vi.fn(() => order.push('refresh'))
  const run = vi.fn(async () => {
    if (result instanceof Error) throw result
    return result
  })
  const { result: hook } = renderHook(() =>
    useCsvImport<string>({
      module: 'herramientas',
      noun: { one: 'herramienta importada', many: 'herramientas importadas' },
      run,
      close,
      refresh,
    }),
  )
  return { onImport: hook.current, run, close, refresh, order }
}

describe('useCsvImport', () => {
  beforeEach(() => vi.clearAllMocks())

  it('finishes the animation, closes, syncs, reloads, toasts and logs, in that order', async () => {
    const { onImport, run, order } = setup({ created: 2, total: 2, errors: [] })
    await expect(onImport(['a', 'b'])).resolves.toEqual({ status: 'OK' })
    expect(run).toHaveBeenCalledWith(['a', 'b'])
    expect(order).toEqual(['animation', 'close', 'sync', 'refresh'])
    expect(showToast).toHaveBeenCalledWith('2 herramientas importadas')
    expect(logCsvImport).toHaveBeenCalledWith(
      'herramientas',
      expect.objectContaining({ created: 2 }),
    )
  })

  it('uses the singular noun for one row', async () => {
    const { onImport } = setup({ status: 'SUCCESS', created: 1 })
    await onImport(['a'])
    expect(showToast).toHaveBeenCalledWith('1 herramienta importada')
  })

  it('reports partial imports with the rows that failed', async () => {
    const { onImport } = setup({ created: 1, total: 3, errors: [{}, {}] })
    await onImport(['a', 'b', 'c'])
    expect(showToast).toHaveBeenCalledWith('1 de 3 filas importadas · 2 con error', 'ok')
  })

  it('hands the server refusal back to the modal and keeps it open', async () => {
    const refusal = {
      status: 'VALIDATION_FAILED' as const,
      error_count: 1,
      error_rows: [1],
      errors: [{ row: 1, fields: { code: ['Repetido'] } }],
    }
    const { onImport, close, order } = setup(refusal)
    await expect(onImport(['a'])).resolves.toEqual(refusal)
    expect(close).not.toHaveBeenCalled()
    expect(order).toEqual([])
    expect(showToast).not.toHaveBeenCalled()
  })

  it('lets a failed request reach the modal, which shows it in place', async () => {
    const { onImport, close } = setup(new Error('Sin conexión.'))
    await expect(onImport(['a'])).rejects.toThrow('Sin conexión.')
    expect(close).not.toHaveBeenCalled()
  })

  it('adds the places of the imported rows to their facility once they went in', async () => {
    const { result: hook } = renderHook(() =>
      useCsvImport<string>({
        module: 'cultivos',
        noun: { one: 'cultivo importado', many: 'cultivos importados' },
        run: async () => ({ created: 1 }),
        close: () => {},
        places: (rows) => rows.map((location) => ({ facility: 'f1', location })),
      }),
    )
    await hook.current(['Lote 3'])
    expect(addLocations).toHaveBeenCalledWith([{ facility: 'f1', location: 'Lote 3' }])
  })
})

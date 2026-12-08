import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent, renderHook } from '@testing-library/react'

// useLiveQuery runs the querier against the fake tables, so the hook reads the
// rows it would read from Dexie.
vi.mock('dexie-react-hooks', async () => {
  const React = await import('react')
  return {
    useLiveQuery: (querier: () => unknown) => {
      const [value, setValue] = React.useState<unknown>(undefined)
      React.useEffect(() => {
        Promise.resolve(querier()).then(setValue)
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [])
      return value
    },
  }
})
vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { db, type SyncRejection } from '@/lib/db'
import { useSyncRejections } from '@/hooks/useSyncRejections'
import { SyncRejectionsButton, SyncRejectionsList } from '@/components/shared/SyncRejections'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

function rejection(extra: Partial<SyncRejection> = {}): SyncRejection {
  return {
    id: 'supplies:s1',
    model: 'supplies',
    record_id: 's1',
    operation: 'update',
    label: 'Urea (IN-1)',
    message: 'Stock insuficiente. Disponible: 2.0.',
    rejected_at: '2026-09-29T15:30:00.000Z',
    ...extra,
  }
}

/** Stores a notice as `pushToServer` does. */
async function store(r: SyncRejection) {
  await fake.sync_rejections.put({ ...r })
}

beforeEach(() => resetFakeDb(fake))

describe('SyncRejectionsList', () => {
  it('shows the module, the record and what the server said, and dismisses one', () => {
    const onDismiss = vi.fn()
    render(
      <SyncRejectionsList
        rejections={[
          rejection(),
          rejection({
            id: 'animals:a1',
            model: 'animals',
            record_id: 'a1',
            operation: 'create',
            label: null,
            message: 'Tu rol no te permite crear ni editar registros.',
          }),
        ]}
        onDismiss={onDismiss}
      />,
    )

    expect(screen.getByText('Insumos · edición')).toBeInTheDocument()
    expect(screen.getByText('Urea (IN-1)')).toBeInTheDocument()
    expect(screen.getByText('Stock insuficiente. Disponible: 2.0.')).toBeInTheDocument()
    expect(screen.getByText('Animales · creación')).toBeInTheDocument()
    expect(screen.getByText('Registro sin nombre')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Descartar el aviso de Urea (IN-1)' }))

    expect(onDismiss).toHaveBeenCalledWith('supplies:s1')
  })

  it('says so when there is nothing', () => {
    render(<SyncRejectionsList rejections={[]} onDismiss={vi.fn()} />)

    expect(screen.getByText('Sin cambios rechazados')).toBeInTheDocument()
  })
})

describe('useSyncRejections', () => {
  it('lists the newest first and dismissing touches only the notice', async () => {
    await fake.supplies.put({ id: 's1', name: 'Urea', quantity: '2.00', version: 3 })
    await store(rejection({ rejected_at: '2026-09-29T10:00:00.000Z' }))
    await store(rejection({ id: 'animals:a1', model: 'animals', record_id: 'a1', label: 'Lola' }))
    const { result } = renderHook(() => useSyncRejections())
    await waitFor(() => expect(result.current.loading).toBe(false))

    expect(result.current.rejections.map((r) => r.id)).toEqual(['animals:a1', 'supplies:s1'])

    await result.current.dismiss('supplies:s1')

    expect(await fake.sync_rejections.get('supplies:s1')).toBeUndefined()
    expect(await fake.sync_rejections.get('animals:a1')).toBeDefined()
    expect(await fake.supplies.get('s1')).toMatchObject({ quantity: '2.00', version: 3 })
  })
})

describe('SyncRejectionsButton', () => {
  it('does not show without refusals', async () => {
    const { container } = render(<SyncRejectionsButton />)
    await new Promise((r) => setTimeout(r, 0))

    expect(container).toBeEmptyDOMElement()
  })

  it('shows how many there are and opens the list', async () => {
    await store(rejection())
    render(<SyncRejectionsButton />)

    const button = await screen.findByRole('button', {
      name: '1 cambio rechazado al sincronizar',
    })
    fireEvent.click(button)

    expect(screen.getByRole('dialog', { name: 'Cambios rechazados' })).toBeInTheDocument()
    expect(screen.getByText('Stock insuficiente. Disponible: 2.0.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Descartar todos' }))

    await waitFor(async () => expect(await fake.sync_rejections.count()).toBe(0))
  })
})

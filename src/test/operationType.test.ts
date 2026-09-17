import { describe, it, expect, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

vi.mock('@/hooks/useTenantStatus', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTenantStatus: vi.fn(),
}))

vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  getAuthHeader: () => ({}),
}))

import { useTenantStatus } from '@/hooks/useTenantStatus'
import { useModuleAccess } from '@/hooks/useModuleAccess'
import type { TenantStatus } from '@/hooks/useTenantStatus'
import { showsAnimals, showsCrops, isOperationType, TENANT_STATUS_CHANGED } from '@/lib/operation'
import { fetchWithAuth } from '@/services/auth'
import { isInCategoryGroup } from '@/features/produccion/types'

const BASE: TenantStatus = {
  plan: 'profesional',
  operation_type: 'mixta',
  billing_status: 'active',
  is_trial: false,
  trial_ends_at: null,
  trial_expired: false,
  days_remaining: null,
  active: true,
  has_payment_method: true,
  next_billing_date: null,
}

describe('showsAnimals / showsCrops', () => {
  it('mixta sees both halves', () => {
    expect(showsAnimals('mixta')).toBe(true)
    expect(showsCrops('mixta')).toBe(true)
  })

  it('ganadera keeps animals and loses crops', () => {
    expect(showsAnimals('ganadera')).toBe(true)
    expect(showsCrops('ganadera')).toBe(false)
  })

  it('agricola keeps crops and loses animals', () => {
    expect(showsAnimals('agricola')).toBe(false)
    expect(showsCrops('agricola')).toBe(true)
  })

  it('shows both while the status is unknown, so the menu does not flash', () => {
    expect(showsAnimals(null)).toBe(true)
    expect(showsCrops(null)).toBe(true)
    expect(showsAnimals(undefined)).toBe(true)
    expect(showsCrops(undefined)).toBe(true)
  })

  it('recognises only the three values the backend stores', () => {
    expect(isOperationType('ganadera')).toBe(true)
    expect(isOperationType('agricola')).toBe(true)
    expect(isOperationType('mixta')).toBe(true)
    expect(isOperationType('agrícola')).toBe(false)
    expect(isOperationType('')).toBe(false)
  })
})

describe('useModuleAccess and the operation type', () => {
  it('an agricola tenant loses Animales and Salud Animal with it', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, operation_type: 'agricola' })
    const { result } = renderHook(() => useModuleAccess())
    expect(result.current.animals).toBe(false)
    expect(result.current.healthAnimals).toBe(false)
    expect(result.current.crops).toBe(true)
  })

  it('a ganadera tenant loses Cultivos only', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, operation_type: 'ganadera' })
    const { result } = renderHook(() => useModuleAccess())
    expect(result.current.animals).toBe(true)
    expect(result.current.healthAnimals).toBe(true)
    expect(result.current.crops).toBe(false)
  })

  it('a mixta tenant sees both', () => {
    vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, operation_type: 'mixta' })
    const { result } = renderHook(() => useModuleAccess())
    expect(result.current.animals).toBe(true)
    expect(result.current.crops).toBe(true)
  })

  it('the two axes are independent: Semilla agricola still gets Cultivos', () => {
    // Crops is not sold per plan, so the cheapest plan reaches it while the
    // same tenant is still short of Herramientas.
    vi.mocked(useTenantStatus).mockReturnValue({
      ...BASE,
      plan: 'semilla',
      operation_type: 'agricola',
    })
    const { result } = renderHook(() => useModuleAccess())
    expect(result.current.crops).toBe(true)
    expect(result.current.tools).toBe(false)
  })

  it('shows everything while the status is loading', () => {
    vi.mocked(useTenantStatus).mockReturnValue(null)
    const { result } = renderHook(() => useModuleAccess())
    expect(result.current.animals).toBe(true)
    expect(result.current.crops).toBe(true)
    expect(result.current.healthAnimals).toBe(true)
  })
})

describe('isInCategoryGroup', () => {
  it('splits the livestock product types', () => {
    expect(isInCategoryGroup('leche', 'ganaderia')).toBe(true)
    expect(isInCategoryGroup('huevo', 'ganaderia')).toBe(true)
    expect(isInCategoryGroup('leche', 'cultivos')).toBe(false)
  })

  it('splits the crop product types', () => {
    expect(isInCategoryGroup('cultivo', 'cultivos')).toBe(true)
    expect(isInCategoryGroup('cafe', 'cultivos')).toBe(true)
    expect(isInCategoryGroup('hortalizas', 'ganaderia')).toBe(false)
  })

  it('keeps "otro" in both halves, mirroring the backend', () => {
    // The catch-all bucket: dropping it from either side would hide batches
    // from every filtered list.
    expect(isInCategoryGroup('otro', 'ganaderia')).toBe(true)
    expect(isInCategoryGroup('otro', 'cultivos')).toBe(true)
  })
})

describe('propagating a change of operation type', () => {
  it('a useTenantStatus instance reloads when the event fires', async () => {
    // The sidebar and the Suscripción screen hold separate copies of this
    // state, so the one that did not make the change has to be told, or the
    // menu keeps the old operation type until the next full load.
    const { useTenantStatus: realHook } =
      await vi.importActual<typeof import('@/hooks/useTenantStatus')>('@/hooks/useTenantStatus')

    const reply = (operationType: string) =>
      ({
        ok: true,
        json: async () => ({ ...BASE, operation_type: operationType }),
      }) as Response

    vi.mocked(fetchWithAuth).mockResolvedValue(reply('ganadera'))
    const { result } = renderHook(() => realHook())
    await waitFor(() => expect(result.current?.operation_type).toBe('ganadera'))

    vi.mocked(fetchWithAuth).mockResolvedValue(reply('agricola'))
    await act(async () => {
      window.dispatchEvent(new Event(TENANT_STATUS_CHANGED))
    })

    await waitFor(() => expect(result.current?.operation_type).toBe('agricola'))
  })
})

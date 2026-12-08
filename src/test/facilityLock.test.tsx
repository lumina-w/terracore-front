import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useState } from 'react'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { db } from '@/lib/db'
import {
  assertFacilityAllows,
  blocks,
  countFacilityRecords,
  FACILITY_DELETED_TIP,
  facilityLockOf,
  FacilityLockedError,
  lockedRowProps,
} from '@/lib/facilityLock'
import { useLockedModalSetter } from '@/hooks/useFacilityLock'
import { resetFakeDb, type FakeDb } from '@/test/fakeDexie'

const fake = db as unknown as FakeDb

const ACTIVE = { id: 'f-1', name: 'Finca Sur', is_active: true }
const PAUSED = { id: 'f-2', name: 'Corral Norte', is_active: false }

describe('facilityLockOf', () => {
  it('locks nothing without a facility, or before the device has any facility', () => {
    expect(facilityLockOf(null, [ACTIVE])).toBeNull()
    expect(facilityLockOf('f-9', [])).toBeNull()
    expect(facilityLockOf('f-1', [ACTIVE])).toBeNull()
  })

  it('says a deactivated facility by name and a missing one as deleted', () => {
    expect(facilityLockOf('f-2', [ACTIVE, PAUSED])).toEqual({
      kind: 'inactive',
      message:
        'La sede Corral Norte está desactivada: actívala en Sedes para editar este registro.',
    })
    expect(facilityLockOf('f-9', [ACTIVE])).toEqual({
      kind: 'deleted',
      message: FACILITY_DELETED_TIP,
    })
  })

  it('an inactive facility stops edits only; a deleted one stops edits and deletes', () => {
    const inactive = facilityLockOf('f-2', [PAUSED])
    const deleted = facilityLockOf('f-9', [ACTIVE])
    expect(blocks(inactive, 'edit')).toBe(true)
    expect(blocks(inactive, 'delete')).toBe(false)
    expect(blocks(deleted, 'edit')).toBe(true)
    expect(blocks(deleted, 'delete')).toBe(true)
    expect(blocks(null, 'edit')).toBe(false)
  })

  it('gives a locked row the hover tip and nothing to a free one', () => {
    expect(lockedRowProps(facilityLockOf('f-9', [ACTIVE]))).toEqual({
      'data-locked-tip': FACILITY_DELETED_TIP,
      'aria-disabled': true,
    })
    expect(lockedRowProps(null)).toEqual({})
  })
})

describe('assertFacilityAllows and countFacilityRecords', () => {
  beforeEach(async () => {
    resetFakeDb(fake)
    await fake.facilities.put({ ...ACTIVE, deleted_at: null })
    await fake.facilities.put({ ...PAUSED, deleted_at: null })
    await fake.animals.put({ id: 'a-1', facility: 'f-2', deleted_at: null })
    await fake.animals.put({ id: 'a-2', facility: 'gone', deleted_at: null })
    await fake.vaccine_records.put({ id: 'v-1', animal: 'a-2', deleted_at: null })
    await fake.crops.put({ id: 'c-1', facility: 'f-1', deleted_at: null })
    await fake.crops.put({ id: 'c-2', facility: null, deleted_at: null })
  })

  it('refuses an edit of a record in a deactivated facility but lets it be deleted', async () => {
    await expect(assertFacilityAllows('animals', 'a-1', 'edit')).rejects.toBeInstanceOf(
      FacilityLockedError,
    )
    await expect(assertFacilityAllows('animals', 'a-1', 'delete')).resolves.toBeUndefined()
  })

  it('pauses a record whose facility was deleted, and a vaccine through its animal', async () => {
    await expect(assertFacilityAllows('animals', 'a-2', 'delete')).rejects.toThrow(
      FACILITY_DELETED_TIP,
    )
    await expect(assertFacilityAllows('vaccine_records', 'v-1', 'edit')).rejects.toThrow(
      FACILITY_DELETED_TIP,
    )
  })

  it('leaves records of active facilities and records with no facility alone', async () => {
    await expect(assertFacilityAllows('crops', 'c-1', 'edit')).resolves.toBeUndefined()
    await expect(assertFacilityAllows('crops', 'c-2', 'delete')).resolves.toBeUndefined()
  })

  it('counts what a facility holds per module, vaccines through their animals', async () => {
    expect(await countFacilityRecords('gone')).toEqual([
      { label: 'Animales', count: 1 },
      { label: 'Registros de salud', count: 1 },
    ])
    expect(await countFacilityRecords('f-1')).toEqual([{ label: 'Cultivos', count: 1 }])
  })
})

describe('useLockedModalSetter', () => {
  type Row = { facility: string }
  type M = { kind: string; row?: Row } | null
  const lockOf = (r: Row) => facilityLockOf(r.facility, [ACTIVE, PAUSED])

  function setup() {
    const notify = vi.fn()
    const hook = renderHook(() => {
      const [modal, setRaw] = useState<M>(null)
      const setModal = useLockedModalSetter<M, Row>(setRaw, lockOf, notify)
      return { modal, setModal }
    })
    return { hook, notify }
  }

  it('does not open the edit of a locked row and tells why', () => {
    const { hook, notify } = setup()
    act(() => hook.result.current.setModal({ kind: 'edit', row: { facility: 'f-2' } }))
    expect(hook.result.current.modal).toBeNull()
    expect(notify).toHaveBeenCalledWith(expect.stringContaining('Corral Norte'))
  })

  it('opens the detail of a locked row and the delete of an inactive one', () => {
    const { hook, notify } = setup()
    act(() => hook.result.current.setModal({ kind: 'detail', row: { facility: 'f-9' } }))
    expect(hook.result.current.modal?.kind).toBe('detail')
    act(() => hook.result.current.setModal({ kind: 'delete', row: { facility: 'f-2' } }))
    expect(hook.result.current.modal?.kind).toBe('delete')
    expect(notify).not.toHaveBeenCalled()
  })

  it('does not open the delete of a row whose facility was deleted', () => {
    const { hook, notify } = setup()
    act(() => hook.result.current.setModal({ kind: 'delete', row: { facility: 'f-9' } }))
    expect(hook.result.current.modal).toBeNull()
    expect(notify).toHaveBeenCalledWith(FACILITY_DELETED_TIP)
  })
})

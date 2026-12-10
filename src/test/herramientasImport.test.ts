import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { parseHerramientasCsv } from '@/features/herramientas/herramientasImport'
import {
  TOOL_IMPORT_HEADERS,
  TOOL_SALE_HEADERS,
  toolImportSpecs,
} from '@/features/herramientas/importSpecs'

/** The headers of the files exported before the rename: they still import. */
const HEADER = 'ID,Nombre,Condicion,UltimoMantenimiento,CostoCompra,CostoMantenimiento,Notas,Sede'
const TODAY = '2026-11-14'
const ONE = [{ id: 'fac-1', name: 'Bodega Principal', is_active: true }]
const TWO = [...ONE, { id: 'fac-2', name: 'Corral 2', is_active: true }]

const parse = (lines: string[], facilities = ONE, existingIds: string[] = []) =>
  parseHerramientasCsv([HEADER, ...lines].join('\n'), { facilities, existingIds, today: TODAY })

describe('parseHerramientasCsv', () => {
  it('reads a "Código" header as ID, and the old "ID" header still works', () => {
    const viaCodigo = parseHerramientasCsv(
      [
        'Código,Nombre,Condicion,UltimoMantenimiento,CostoCompra,CostoMantenimiento,Notas,Sede',
        'HER-001,Pala,Bueno,2026-01-01,0,0,,',
      ].join('\n'),
      { facilities: ONE },
    )
    expect(viaCodigo.errors).toEqual([])
    expect(viaCodigo.rows[0].ok).toBe(true)
    expect(viaCodigo.rows[0].data?.id).toBe('HER-001')

    const viaId = parse(['HER-002,Pala,Bueno,2026-01-01,0,0,,'])
    expect(viaId.rows[0].data?.id).toBe('HER-002')
  })

  it('reports the missing required columns', () => {
    const res = parseHerramientasCsv('Nombre\nPala', { facilities: ONE })
    expect(res.errors).toContain("Falta columna 'Identificador único'.")
    expect(res.errors).toContain("Falta columna 'Costo de compra'.")
  })

  it('applies the shared money rule: 0 and a decimal comma pass, dots do not', () => {
    const res = parse([
      'HER-010,A,Bueno,2026-01-01,0,"1500,50",,',
      'HER-011,B,Bueno,2026-01-01,1.500,0,,',
      'HER-012,C,Bueno,2026-01-01,1.5,0,,',
      'HER-013,D,Bueno,2026-01-01,,0,,',
      'HER-014,E,Bueno,2026-01-01,-3,0,,',
    ])
    expect(res.rows[0].ok).toBe(true)
    expect(res.rows[0].data).toMatchObject({ purchase_cost: 0, maintenance_cost: 1500.5 })
    expect(res.rows[1].error).toMatch(/Columna Costo de compra: "1.500" no es válido/)
    expect(res.rows[2].error).toMatch(/Columna Costo de compra: "1.5" no es válido/)
    expect(res.rows[3].error).toMatch(/Columna Costo de compra: vacío \(requerido\)/)
    expect(res.rows[4].error).toMatch(/Columna Costo de compra: "-3" no es válido/)
  })

  it('Sede: blank means the active facility when there is only one', () => {
    const res = parse(['HER-020,Pala,Bueno,2026-01-01,0,0,,'])
    expect(res.rows[0].ok).toBe(true)
    expect(res.rows[0].data?.facility).toBeUndefined()
    expect(res.rows[0].cells[TOOL_IMPORT_HEADERS.indexOf('Sede')]).toBe('Sede activa')
  })

  it('Sede: required with more than one facility, and must be a registered one', () => {
    const res = parse(
      [
        'HER-021,Pala,Bueno,2026-01-01,0,0,,',
        'HER-022,Pala,Bueno,2026-01-01,0,0,,Sede Fantasma',
        'HER-023,Pala,Bueno,2026-01-01,0,0,,Corral 2',
      ],
      TWO,
    )
    expect(res.rows[0].error).toMatch(/Columna Sede: vacía. Con más de una sede/)
    expect(res.rows[1].error).toMatch(
      /Columna Sede: "Sede Fantasma" no es una sede registrada. Sedes registradas: Bodega Principal, Corral 2/,
    )
    expect(res.rows[2].ok).toBe(true)
    expect(res.rows[2].data?.facility).toBe('fac-2')
  })

  it('an inactive facility does not count toward the more-than-one rule', () => {
    const res = parse(
      ['HER-024,Pala,Bueno,2026-01-01,0,0,,'],
      [...ONE, { id: 'fac-3', name: 'Vieja', is_active: false }],
    )
    expect(res.rows[0].ok).toBe(true)
  })

  it('keeps the other validations: duplicate ID, unknown condition, empty date', () => {
    const res = parse(
      [
        'HER-001,Pala,Bueno,2026-01-01,0,0,,',
        'HER-030,Pala,Bueno,2026-01-01,0,0,,',
        'HER-030,Pala,Bueno,2026-01-01,0,0,,',
        'HER-031,Pala,Rota,2026-01-01,0,0,,',
        'HER-032,Pala,Bueno,,0,0,,',
      ],
      ONE,
      ['HER-001'],
    )
    expect(res.rows.map((r) => r.ok)).toEqual([false, true, false, false, false])
    expect(res.rows[0].error).toContain('Columna Identificador único: "HER-001" duplicado')
    expect(res.rows[2].error).toContain('Columna Identificador único: "HER-030" duplicado')
    expect(res.rows[3].error).toMatch(/Columna Condición de la herramienta: "Rota" no reconocido/)
    expect(res.rows[4].error).toMatch(/Columna Fecha del último mantenimiento: vacío/)
  })

  it('refuses a future or malformed maintenance date and a deactivated facility', () => {
    const res = parse(
      [
        'HER-050,Pala,Bueno,2026-12-01,0,0,,',
        'HER-051,Pala,Bueno,01/02/2026,0,0,,',
        'HER-052,Pala,bueno,2026-01-01,0,0,,Vieja',
      ],
      [...ONE, { id: 'fac-3', name: 'Vieja', is_active: false }],
    )
    expect(res.rows[0].error).toContain('es fecha futura')
    expect(res.rows[1].error).toContain('debe ser YYYY-MM-DD')
    expect(res.rows[2].error).toContain('está desactivada')
    expect(res.rows[2].error).not.toContain('Condición de la herramienta')
  })
})

describe('Herramientas import columns', () => {
  it('template, spec table and preview follow the table order, with ID (never Código) first', () => {
    expect([...TOOL_IMPORT_HEADERS]).toEqual([
      'Identificador único',
      'Nombre de la herramienta',
      'Condición de la herramienta',
      'Fecha del último mantenimiento',
      'Costo de compra',
      'Costo del último mantenimiento',
      'Sede',
      'Notas de la herramienta',
    ])
    // The spec table also describes the optional sale columns, after the tool's own.
    expect(toolImportSpecs(['Bueno']).map((s) => s.col)).toEqual([
      ...TOOL_IMPORT_HEADERS,
      ...TOOL_SALE_HEADERS,
    ])
    const res = parse(['HER-040,Pala,Bueno,2026-01-01,10,20,Nota,Bodega Principal'])
    expect(res.rows[0].cells).toEqual([
      'HER-040',
      'Pala',
      'Bueno',
      '2026-01-01',
      '10',
      '20',
      'Bodega Principal',
      'Nota',
      '',
      '',
      '',
      '',
    ])
    // A file with the new headers reads the same.
    const fresh = parseHerramientasCsv(
      [
        TOOL_IMPORT_HEADERS.join(','),
        'HER-041,Pala,Bueno,2026-01-01,10,20,Bodega Principal,Nota',
      ].join('\n'),
      { facilities: ONE, today: TODAY },
    )
    expect(fresh.rows[0].ok).toBe(true)
    expect(fresh.rows[0].data?.notas).toBe('Nota')
  })
})

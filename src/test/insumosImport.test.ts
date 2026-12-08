import { describe, it, expect, vi } from 'vitest'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { insumoCsvTemplate, parseInsumosCsv } from '@/features/insumos/insumosImport'
import { INSUMO_CSV_COLS, insumoImportSpecs } from '@/features/insumos/importSpecs'
import { csvEscape } from '@/lib/csv'

const HEADER = INSUMO_CSV_COLS.join(',')
/** The headers of the files exported before the column rename. */
const OLD_HEADER =
  'ID,Nombre,Categoria,Cantidad,Unidad,Minimo,Proveedor,Ubicación,UltimaCompra,CostoUnitario,Notas,Sede'
const ONE = [{ id: 'fac-1', name: 'Bodega Principal', is_active: true }]
const TWO = [...ONE, { id: 'fac-2', name: 'Corral 2', is_active: true }]
const TODAY = '2026-11-12'

function row(over: Partial<Record<(typeof INSUMO_CSV_COLS)[number], string>> = {}): string {
  const base: Record<(typeof INSUMO_CSV_COLS)[number], string> = {
    'Identificador único': 'SUP-010',
    // One name per ID: two rows with the same name in one facility are refused.
    'Nombre del insumo': `Sal mineralizada ${over['Identificador único'] ?? 'SUP-010'}`,
    'Tipo de insumo': 'Suplementos',
    'Cantidad en stock': '100',
    Unidad: 'kg',
    'Contenido por unidad': '',
    'Unidad del contenido': '',
    'Stock mínimo': '20',
    Proveedor: 'Solla',
    Ubicación: 'Bodega 1',
    'Nivel de stock': 'Suficiente',
    'Fecha de la última compra': '2025-01-01',
    'Costo unitario': '5000',
    'Fecha de creación': '2026-11-17',
    'Notas del insumo': '',
    Sede: '',
    ...over,
  }
  return INSUMO_CSV_COLS.map((c) => csvEscape(base[c])).join(',')
}

const parse = (lines: string[], facilities = ONE, header = HEADER) =>
  parseInsumosCsv([header, ...lines].join('\n'), { facilities, today: TODAY })

describe('Insumos import: column order', () => {
  it('template, spec table and preview follow the Insumos table', () => {
    const expected = [
      'Identificador único',
      'Nombre del insumo',
      'Tipo de insumo',
      'Proveedor',
      'Cantidad en stock',
      'Unidad',
      'Contenido por unidad',
      'Unidad del contenido',
      'Stock mínimo',
      'Ubicación',
      'Sede',
      'Nivel de stock',
      'Fecha de la última compra',
      'Costo unitario',
      'Fecha de creación',
      'Notas del insumo',
    ]
    expect([...INSUMO_CSV_COLS]).toEqual(expected)
    expect(insumoImportSpecs(undefined, ['Bodega Principal']).map((s) => s.col)).toEqual(expected)
    const tpl = insumoCsvTemplate(['Bodega Principal'])
    expect([...tpl.headers]).toEqual(expected)
    expect(tpl.rows[0]).toHaveLength(expected.length)
    expect(tpl.rows[0][expected.indexOf('Sede')]).toBe('Bodega Principal')
    // The template's example row is itself importable.
    const res = parseInsumosCsv(
      [tpl.headers.join(','), tpl.rows[0].map(csvEscape).join(',')].join('\n'),
      {
        facilities: ONE,
        today: TODAY,
      },
    )
    expect(res.rows[0].ok).toBe(true)
    expect(res.rows[0].cells).toHaveLength(expected.length)
    expect(insumoImportSpecs().some((s) => s.col === 'Código')).toBe(false)
    expect(res.rows[0].data?.cantidad).toBe(1250.5)
  })

  it('reads Sede, Ubicación and Notas with the shared rules', () => {
    const res = parseInsumosCsv(
      [
        HEADER,
        row({ 'Identificador único': 'SUP-200', Sede: 'Vieja' }),
        row({ 'Identificador único': 'SUP-201', Ubicación: 'x'.repeat(256) }),
        row({ 'Identificador único': 'SUP-202', 'Nombre del insumo': 'n'.repeat(256) }),
      ].join('\n'),
      {
        facilities: [...ONE, { id: 'f-old', name: 'Vieja', is_active: false }],
        today: TODAY,
      },
    )
    const [inactive, longPlace, longName] = res.rows
    expect(inactive.error).toContain('está desactivada')
    expect(longPlace.error).toContain('Columna Ubicación: máximo 255 caracteres')
    expect(longName.error).toContain('Columna Nombre del insumo: máximo 255 caracteres')
  })
})

describe('Insumos import: headers', () => {
  it('reads a "Código" header as ID and the old "Nota" header as Notas', () => {
    const header = HEADER.replace('Identificador único', 'Código').replace(
      'Notas del insumo',
      'Nota',
    )
    const res = parse(
      [row({ 'Identificador único': 'SUP-021', 'Notas del insumo': 'Buena' })],
      ONE,
      header,
    )
    expect(res.errors).toEqual([])
    expect(res.rows[0].ok).toBe(true)
    expect(res.rows[0].data?.id).toBe('SUP-021')
    expect(res.rows[0].data?.nota).toBe('Buena')
  })

  it('still reads a file with the old headers (Categoria, Minimo, UltimaCompra...)', () => {
    const line = 'SUP-030,Sal,Suplementos,100,kg,20,Solla,Bodega 1,2025-01-01,5000,,'
    const res = parse([line], ONE, OLD_HEADER)
    expect(res.errors).toEqual([])
    expect(res.rows[0].ok).toBe(true)
    expect(res.rows[0].data?.categoria).toBe('Suplementos')
  })

  it('reports missing required columns', () => {
    const res = parseInsumosCsv('Nombre\nSal', { today: TODAY })
    expect(res.errors).toContain("Falta columna 'Costo unitario'.")
    expect(res.errors).toContain("Falta columna 'Tipo de insumo'.")
    expect(res.errors).toContain("Falta columna 'Identificador único'.")
  })
})

describe('Insumos import: Costo unitario money rule', () => {
  it('accepts 0 and up to 2 decimals', () => {
    const res = parse([
      row({ 'Costo unitario': '0' }),
      row({ 'Identificador único': 'SUP-011', 'Costo unitario': '1500,5' }),
    ])
    expect(res.rows.map((r) => r.ok)).toEqual([true, true])
    expect(res.rows[0].data?.unit_cost).toBe(0)
    expect(res.rows[1].data?.unit_cost).toBe(1500.5)
  })

  it.each(['1.500', '$5000', '1500.5', '-1', '1,555'])('refuses %s', (v) => {
    const r = parse([row({ 'Costo unitario': v })]).rows[0]
    expect(r.ok).toBe(false)
    expect(r.error).toContain('Columna Costo unitario')
  })

  it('reports an empty cost as required', () => {
    const r = parse([row({ 'Costo unitario': '' })]).rows[0]
    expect(r.ok).toBe(false)
    expect(r.error).toContain('vacío (requerido)')
  })
})

describe('Insumos import: Sede rule', () => {
  it('matches a registered name ignoring case and accents', () => {
    const r = parse([row({ Sede: 'bodega PRINCIPAL' })], TWO).rows[0]
    expect(r.ok).toBe(true)
    expect(r.data?.facility).toBe('fac-1')
    expect(r.cells[INSUMO_CSV_COLS.indexOf('Sede')]).toBe('Bodega Principal')
  })

  it('refuses a name that is not registered and lists the registered ones', () => {
    const r = parse([row({ Sede: 'Sede Fantasma' })], TWO).rows[0]
    expect(r.ok).toBe(false)
    expect(r.error).toContain('"Sede Fantasma" no es una sede registrada')
    expect(r.error).toContain('Bodega Principal, Corral 2')
  })

  it('leaves a blank Sede for the active facility when there is only one', () => {
    const r = parse([row({ Sede: '' })], ONE).rows[0]
    expect(r.ok).toBe(true)
    expect(r.data?.facility).toBeUndefined()
  })

  it('requires the Sede when there is more than one active facility', () => {
    const r = parse([row({ Sede: '' })], TWO).rows[0]
    expect(r.ok).toBe(false)
    expect(r.error).toContain('Columna Sede: vacía')
    const inactive = [ONE[0], { ...TWO[1], is_active: false }]
    expect(parse([row({ Sede: '' })], inactive).rows[0].ok).toBe(true)
  })
})

describe('Insumos import: ID by type', () => {
  it('requires the ID, PREFIJO-NNN with the prefix of its Tipo, unique', () => {
    const res = parseInsumosCsv(
      [
        HEADER,
        row({ 'Identificador único': '' }),
        row({ 'Identificador único': 'SUP-1' }),
        row({ 'Identificador único': 'INS-001' }),
        row({ 'Identificador único': 'VAC-001' }),
        row({ 'Identificador único': 'SUP-500' }),
        row({ 'Identificador único': 'SUP-500' }),
        row({ 'Identificador único': 'SUP-001' }),
        row({ 'Identificador único': 'VAC-002', 'Tipo de insumo': 'Vacuna' }),
      ].join('\n'),
      { existingIds: ['SUP-001'], facilities: ONE, today: TODAY },
    )
    const [blank, badFormat, oldPrefix, wrongType, first, dup, existing, vaccine] = res.rows
    expect(blank.error).toContain('Columna Identificador único: vacío (requerido)')
    expect(badFormat.error).toContain('debe ser PREFIJO-NNN')
    expect(oldPrefix.error).toContain('esperado "SUP"')
    expect(wrongType.error).toContain('no corresponde al tipo "Suplementos"')
    expect(first.ok).toBe(true)
    expect(dup.error).toContain('duplicado')
    expect(existing.error).toContain('duplicado')
    expect(vaccine.ok).toBe(true)
  })

  it('lists one prefix per type in the ID rule and marks the column required', () => {
    const id = insumoImportSpecs().find((s) => s.col === 'Identificador único')
    expect(id?.required).toBe(true)
    expect(id?.ex).toBe('ALI-001')
  })
})

describe('Insumos import: row rules kept from the old modal', () => {
  it('checks type, unit, quantities and date', () => {
    const res = parseInsumosCsv(
      [
        HEADER,
        row({ 'Identificador único': 'SUP-100', 'Tipo de insumo': 'Juguetes' }),
        row({ 'Identificador único': 'SUP-101', Unidad: 'litros' }),
        row({ 'Identificador único': 'SUP-106', Ubicación: '' }),
        row({ 'Identificador único': 'SUP-102', 'Cantidad en stock': '1.500' }),
        row({ 'Identificador único': 'SUP-103', 'Fecha de la última compra': '2027-01-01' }),
        row({ 'Identificador único': 'SUP-104', 'Fecha de la última compra': '01/01/2025' }),
        row({ 'Identificador único': 'SUP-105', Unidad: 'KG', 'Cantidad en stock': '0,5' }),
      ].join('\n'),
      { facilities: ONE, today: TODAY },
    )
    const [tipo, unit, noLocation, qty, future, fmt, ok] = res.rows
    expect(noLocation.error).toContain('Columna Ubicación: vacío (requerido)')
    expect(tipo.error).toContain('Columna Tipo de insumo: "Juguetes" no reconocido')
    expect(unit.error).toContain('Columna Unidad: "litros" no reconocida')
    expect(qty.error).toContain('Columna Cantidad')
    expect(future.error).toContain('es fecha futura')
    expect(fmt.error).toContain('debe ser YYYY-MM-DD')
    expect(ok.ok).toBe(true)
    expect(ok.data?.unidad).toBe('kg')
    expect(ok.data?.cantidad).toBe(0.5)
    expect(ok.data?.ubicacion).toBe('Bodega 1')
    expect(res.rows.map((r) => r.line)).toEqual([2, 3, 4, 5, 6, 7, 8])
  })

  it('caps Notas at 500 characters', () => {
    expect(parse([row({ 'Notas del insumo': 'a'.repeat(501) })]).rows[0].error).toContain(
      'máximo 500',
    )
  })
})

describe('Insumos import: stock with no purchase on record', () => {
  it('takes a row without Proveedor or Última compra', () => {
    const { rows } = parse([row({ Proveedor: '', 'Fecha de la última compra': '' })])
    expect(rows[0].ok).toBe(true)
    expect(rows[0].data).toMatchObject({ proveedor: '', ultimaCompra: '' })
  })

  it('still checks a date that is written', () => {
    expect(parse([row({ 'Fecha de la última compra': '01/02/2025' })]).rows[0].error).toContain(
      'debe ser YYYY-MM-DD',
    )
  })
})

describe('Insumos import: content per unit', () => {
  it('takes the pair together, above 0 and in a dose unit other than the stock one', () => {
    const res = parse([
      row({
        'Identificador único': 'VAC-001',
        'Tipo de insumo': 'Vacuna',
        Unidad: 'caja',
        'Contenido por unidad': '200',
        'Unidad del contenido': 'ml',
      }),
      row({
        'Identificador único': 'VAC-002',
        'Tipo de insumo': 'Vacuna',
        'Contenido por unidad': '200',
      }),
      row({
        'Identificador único': 'VAC-003',
        'Tipo de insumo': 'Vacuna',
        'Contenido por unidad': '0',
        'Unidad del contenido': 'ml',
      }),
      row({
        'Identificador único': 'VAC-004',
        'Tipo de insumo': 'Vacuna',
        Unidad: 'ml',
        'Contenido por unidad': '1',
        'Unidad del contenido': 'ml',
      }),
      row({
        'Identificador único': 'VAC-005',
        'Tipo de insumo': 'Vacuna',
        'Contenido por unidad': '5',
        'Unidad del contenido': 'litros',
      }),
    ])
    const [ok, alone, zero, same, unknown] = res.rows
    expect(ok.ok).toBe(true)
    expect(ok.data?.contenidoPorUnidad).toBe(200)
    expect(ok.data?.contenidoUnidad).toBe('ml')
    expect(alone.error).toContain('van juntas')
    expect(zero.error).toContain('Columna Contenido por unidad')
    expect(same.error).toContain('es la misma Unidad del stock')
    expect(unknown.error).toContain('Columna Unidad del contenido: "litros" no reconocida')
  })
})

describe('Insumos import: name unique per facility', () => {
  it('refuses a name already used in that facility, in the system or in the file', () => {
    const res = parseInsumosCsv(
      [
        HEADER,
        row({ 'Identificador único': 'SUP-301', 'Nombre del insumo': 'Melaza' }),
        row({ 'Identificador único': 'SUP-302', 'Nombre del insumo': 'MELAZA ' }),
        row({ 'Identificador único': 'SUP-303', 'Nombre del insumo': 'Sal', Sede: 'Corral 2' }),
        row({
          'Identificador único': 'SUP-304',
          'Nombre del insumo': 'Sal',
          Sede: 'Bodega Principal',
        }),
      ].join('\n'),
      {
        facilities: TWO,
        existingSupplies: [{ nombre: 'sal', facility: 'fac-2' }],
        today: TODAY,
      },
    )
    const [first, repeated, inSystem, otherFacility] = res.rows
    // Two facilities and blank Sede: the Sede error, not a name one.
    expect(first.error).toContain('Columna Sede')
    expect(repeated.error).not.toContain('Columna Nombre')
    expect(inSystem.error).toContain('Columna Nombre del insumo: "Sal" ya existe en esa sede')
    expect(otherFacility.ok).toBe(true)
  })

  it('catches a repeat inside the file with one facility', () => {
    const res = parse([
      row({ 'Identificador único': 'SUP-311', 'Nombre del insumo': 'Melaza' }),
      row({ 'Identificador único': 'SUP-312', 'Nombre del insumo': 'melaza' }),
    ])
    expect(res.rows[0].ok).toBe(true)
    expect(res.rows[1].error).toContain('ya existe en esa sede')
  })
})

describe('Insumos import: Proveedor and the Finanzas catalog', () => {
  it('is free text below Profesional', () => {
    const res = parse([row({ 'Identificador único': 'SUP-401', Proveedor: 'Cualquiera' })])
    expect(res.rows[0].data?.proveedor).toBe('Cualquiera')
    const spec = insumoImportSpecs().find((s) => s.col === 'Proveedor')
    expect(spec?.rule?.format).toBe('Texto')
  })

  it('links by name to a registered supplier when the plan has the catalog', () => {
    const res = parseInsumosCsv(
      [
        HEADER,
        row({ 'Identificador único': 'SUP-411', Proveedor: 'solla' }),
        row({ 'Identificador único': 'SUP-412', Proveedor: 'Otro SA' }),
        row({ 'Identificador único': 'SUP-413', Proveedor: '' }),
      ].join('\n'),
      { facilities: ONE, suppliers: ['Solla', 'Italcol'], today: TODAY },
    )
    const [linked, unknown, blank] = res.rows
    expect(linked.data?.proveedor).toBe('Solla')
    expect(unknown.error).toContain(
      'no está registrado en Finanzas. Proveedores registrados: Solla, Italcol',
    )
    expect(blank.ok).toBe(true)
    const spec = insumoImportSpecs(undefined, [], undefined, ['Solla']).find(
      (s) => s.col === 'Proveedor',
    )
    expect(spec?.rule?.format).toBe('nombre_proveedor')
  })
})

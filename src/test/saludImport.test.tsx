import { describe, expect, it } from 'vitest'
import { parseVacunasCsv, vaccineSupplyNames } from '@/features/salud-animal/saludImport'
import { VAC_COLUMNS, vacImportSpecs } from '@/features/salud-animal/importSpecs'
import type { Insumo } from '@/features/insumos/types'

const supply = (over: Partial<Insumo>): Insumo => ({
  _uuid: 'sup-1',
  id: 'INS-001',
  nombre: 'Aftosa',
  categoria: 'Vacuna',
  cantidad: 10,
  minimo: 0,
  unidad: 'ml',
  proveedor: '',
  ultimaCompra: '',
  ...over,
})

const ctx = {
  animals: [{ code: 'BOV-001', facility: 'f1' }],
  insumos: [
    supply({}),
    supply({ _uuid: 'sup-2', nombre: 'Brucelosis', unidad: 'dosis', cantidad: 5 }),
    supply({ _uuid: 'sup-3', nombre: 'Ivermectina', categoria: 'Medicamento' }),
  ],
  today: '2026-11-12',
}

const HEADER = VAC_COLUMNS.join(',')
const GOOD = [
  'BOV-001',
  'Aftosa',
  '2026-03-14',
  '2027-03-14',
  '2',
  'ml',
  'exitoso',
  '25000',
  'No',
  '',
]

function parseOne(cells: string[], header = HEADER) {
  return parseVacunasCsv(`${header}\n${cells.join(',')}`, ctx).rows[0]
}

function withCell(col: (typeof VAC_COLUMNS)[number], value: string) {
  const cells = [...GOOD]
  cells[VAC_COLUMNS.indexOf(col)] = value
  return cells
}

describe('parseVacunasCsv', () => {
  it('uses the Historial table order, then Resultado, Costo, Próxima dosis aplicada and Notas', () => {
    expect([...VAC_COLUMNS]).toEqual([
      'Animal',
      'Vacuna',
      'Aplicada',
      'Próxima dosis',
      'Dosis',
      'Unidad',
      'Resultado',
      'Costo',
      'Próxima dosis aplicada',
      'Notas',
    ])
    expect(vacImportSpecs([]).map((s) => s.col)).toEqual([...VAC_COLUMNS])
    expect(parseOne(GOOD).cells).toEqual(GOOD)
  })

  it('accepts a good row and builds the import payload', () => {
    const row = parseOne(GOOD)
    expect(row.ok).toBe(true)
    expect(row.data).toEqual({
      animal_code: 'BOV-001',
      vaccine_name: 'Aftosa',
      applied_at: '2026-03-14',
      expires_at: '2027-03-14',
      next_dose_applied: false,
      dose: '2',
      unit: 'ml',
      result: 'exitoso',
      treatment_cost: '25000',
    })
  })

  it('carries Notas as notes', () => {
    const row = parseOne(withCell('Notas', 'Fiebre leve'))
    expect(row.ok).toBe(true)
    expect(row.data?.notes).toBe('Fiebre leve')
  })

  it('refuses a vaccine that is not in Insumos with category Vacuna', () => {
    const missing = parseOne(withCell('Vacuna', 'Rabia'))
    expect(missing.ok).toBe(false)
    expect(missing.error).toMatch(/Columna Vacuna: "Rabia" no existe en Insumos/)
    // A Medicamento with the same name does not count.
    expect(parseOne(withCell('Vacuna', 'Ivermectina')).ok).toBe(false)
  })

  it('matches the vaccine name ignoring case and accents and sends the Insumos name', () => {
    const row = parseOne(withCell('Vacuna', ' AFTÓSA '))
    expect(row.ok).toBe(true)
    expect(row.data?.vaccine_name).toBe('Aftosa')
  })

  it('refuses a dose above the stock of the vaccine', () => {
    const row = parseOne(withCell('Dosis', '"10,5"'))
    expect(row.ok).toBe(false)
    expect(row.error).toMatch(/Columna Dosis: .*supera el stock de "Aftosa"/)
    expect(parseOne(withCell('Dosis', '10')).ok).toBe(true)
  })

  it('keeps the dose rule of up to 3 decimals', () => {
    expect(parseOne(withCell('Dosis', '"1,125"')).data?.dose).toBe('1.125')
    expect(parseOne(withCell('Dosis', '"1,1255"')).ok).toBe(false)
  })

  it('refuses a unit outside ml, cc, ui, g and one that differs from the supply', () => {
    const bad = parseOne(withCell('Unidad', 'litros'))
    expect(bad.ok).toBe(false)
    expect(bad.error).toMatch(/Columna Unidad: "litros" no reconocida/)
    expect(parseOne(withCell('Unidad', 'g')).error).toMatch(/no coincide con la unidad/)
    // cc is the same as ml.
    expect(parseOne(withCell('Unidad', 'cc')).ok).toBe(true)
    // A supply whose unit is not one of the four is not compared.
    const other = withCell('Vacuna', 'Brucelosis')
    other[VAC_COLUMNS.indexOf('Unidad')] = 'ui'
    expect(parseOne(other).ok).toBe(true)
  })

  it('accepts exitoso and reacción only, never pendiente', () => {
    for (const v of ['reaccion', 'Reacción', 'reacción adversa']) {
      expect(parseOne(withCell('Resultado', v)).data?.result, v).toBe('reaccion')
    }
    const pending = parseOne(withCell('Resultado', 'pendiente'))
    expect(pending.ok).toBe(false)
    expect(pending.error).toMatch(/Columna Resultado: "pendiente" no reconocido/)
  })

  it('uses the shared money rule for Costo', () => {
    expect(parseOne(withCell('Costo', '0')).ok).toBe(true)
    expect(parseOne(withCell('Costo', '"1.500,00"')).ok).toBe(false)
    expect(parseOne(withCell('Costo', '')).error).toMatch(/Columna Costo: vacío/)
  })

  it('keeps the animal, future date and duplicate checks', () => {
    expect(parseOne(withCell('Animal', 'BOV-999')).error).toMatch(/no existe en tu finca/)
    expect(parseOne(withCell('Aplicada', '2026-12-01')).error).toMatch(/fecha futura/)
    const result = parseVacunasCsv(`${HEADER}\n${GOOD.join(',')}\n${GOOD.join(',')}`, ctx)
    expect(result.rows[1].ok).toBe(false)
    expect(result.rows[1].error).toMatch(/duplicada de la línea 2/)
  })

  it('leaves Próxima dosis aplicada and Notas optional, the rest required', () => {
    for (const col of VAC_COLUMNS) {
      const optional = col === 'Próxima dosis aplicada' || col === 'Notas'
      expect(parseOne(withCell(col, '')).ok, col).toBe(optional)
    }
    const header = VAC_COLUMNS.filter((c) => c !== 'Notas' && c !== 'Próxima dosis aplicada')
    const res = parseVacunasCsv(`${header.join(',')}\n${GOOD.slice(0, 8).join(',')}`, ctx)
    expect(res.errors).toEqual([])
    expect(res.rows[0].ok).toBe(true)
    expect(parseVacunasCsv('Animal,Vacuna\nBOV-001,Aftosa', ctx).errors).toContain(
      "Falta columna 'Aplicada'.",
    )
  })

  it('still reads files with the old header names', () => {
    const old =
      'Animal,Vacuna,Fecha_aplicacion,Fecha_vencimiento,Proxima_aplicada,Dosis,Unidad,Resultado,Costo'
    const res = parseVacunasCsv(
      `${old}\nBOV-001,Aftosa,2026-03-14,2027-03-14,Sí,2,ml,exitoso,25000`,
      ctx,
    )
    expect(res.errors).toEqual([])
    expect(res.rows[0].ok).toBe(true)
    expect(res.rows[0].data?.next_dose_applied).toBe(true)
  })

  it('lists the vaccines of Insumos once each', () => {
    expect(vaccineSupplyNames([...ctx.insumos, supply({ _uuid: 'x', nombre: 'aftosa' })])).toEqual([
      'Aftosa',
      'Brucelosis',
    ])
  })
})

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
  vets: [{ id: 'user-1', name: 'Dra. Ana Pérez', email: 'ana@finca.co' }],
  today: '2026-11-12',
}

const HEADER = VAC_COLUMNS.join(',')
const GOOD = VAC_COLUMNS.map(
  (c) =>
    ({
      'Animal (nombre e identificador)': 'BOV-001',
      'Tipo de evento': 'Vacunación',
      'Vacuna o medicamento': 'Aftosa',
      'Fecha de aplicación': '2026-03-14',
      'Fecha de la próxima dosis': '2027-03-14',
      'Dosis aplicada': '2',
      Unidad: 'ml',
      'Resultado del tratamiento': 'exitoso',
      'Próxima dosis aplicada': 'No',
      Veterinario: 'Dra. Ana Pérez',
      'Horas de trabajo': '2',
      Costo: '25000',
      'Lote del medicamento': 'L-1',
    })[c as string] ?? '',
)

function parseOne(cells: string[], header = HEADER) {
  return parseVacunasCsv(`${header}\n${cells.join(',')}`, ctx).rows[0]
}

function withCell(col: (typeof VAC_COLUMNS)[number], value: string, base = GOOD) {
  const cells = [...base]
  cells[VAC_COLUMNS.indexOf(col)] = value
  return cells
}

function row(values: Partial<Record<(typeof VAC_COLUMNS)[number], string>>) {
  return VAC_COLUMNS.map(
    (c) =>
      values[c] ??
      {
        'Tipo de evento': 'Vacunación',
        Veterinario: 'Dra. Ana Pérez',
        'Horas de trabajo': '2',
      }[c] ??
      '',
  )
}

describe('parseVacunasCsv', () => {
  it('uses the Historial table order, then the columns the table does not show', () => {
    expect(VAC_COLUMNS).toHaveLength(37)
    expect(VAC_COLUMNS.at(-1)).toBe('Notas del evento')
    expect(vacImportSpecs([]).map((s) => s.col)).toEqual([...VAC_COLUMNS])
    expect(parseOne(GOOD).cells).toEqual(GOOD)
  })

  it('accepts a good vaccination and builds the import payload', () => {
    const r = parseOne(GOOD)
    expect(r.ok).toBe(true)
    expect(r.data).toEqual({
      animal_code: 'BOV-001',
      event_type: 'vacunacion',
      vaccine_name: 'Aftosa',
      applied_at: '2026-03-14',
      expires_at: '2027-03-14',
      next_dose_applied: false,
      dose: '2',
      unit: 'ml',
      result: 'exitoso',
      treatment_cost: '25000',
      batch_lot: 'L-1',
      responsible: 'user-1',
      hours_worked: '2',
    })
  })

  it('carries Notas, Sede and Ubicación when given', () => {
    const r = parseOne(
      withCell(
        'Notas del evento',
        'Sin novedad',
        withCell('Ubicación', 'Potrero 1', withCell('Sede', 'Norte')),
      ),
    )
    expect(r.data?.notes).toBe('Sin novedad')
    expect(r.data?.facility_name).toBe('Norte')
    expect(r.data?.location).toBe('Potrero 1')
  })

  it('requires a type and keeps the next dose optional', () => {
    const r = parseOne(withCell('Fecha de la próxima dosis', '', withCell('Tipo de evento', '')))
    expect(r.ok).toBe(false)
    expect(r.error).toMatch(/Tipo de evento: vacío/)
  })

  it('refuses an unknown type', () => {
    expect(parseOne(withCell('Tipo de evento', 'Parto')).error).toMatch(/Tipo de evento/)
  })

  it('refuses a vaccine that is not in Insumos with category Vacuna', () => {
    expect(parseOne(withCell('Vacuna o medicamento', 'Rabia')).error).toMatch(
      /no existe en Insumos/,
    )
    expect(parseOne(withCell('Vacuna o medicamento', 'Ivermectina')).ok).toBe(false)
  })

  it('matches the vaccine name ignoring case and accents and sends the Insumos name', () => {
    const r = parseOne(withCell('Vacuna o medicamento', 'AFTOSA'))
    expect(r.ok).toBe(true)
    expect(r.data?.vaccine_name).toBe('Aftosa')
  })

  it('a treatment takes any medication name and no stock check', () => {
    const r = parseOne(
      row({
        'Animal (nombre e identificador)': 'BOV-001',
        'Tipo de evento': 'Tratamiento',
        'Vacuna o medicamento': 'Oxitetraciclina',
        'Fecha de aplicación': '2026-03-14',
        'Dosis aplicada': '10',
        Unidad: 'ml',
        'Resultado del tratamiento': 'exitoso',
        Costo: '0',
      }),
    )
    expect(r.ok, r.error).toBe(true)
    expect(r.data?.event_type).toBe('tratamiento')
  })

  it('a review needs its findings and no dose', () => {
    const base = {
      'Animal (nombre e identificador)': 'BOV-001',
      'Tipo de evento': 'Revisión',
      'Fecha de aplicación': '2026-03-14',
      Costo: '0',
    }
    expect(parseOne(row(base)).error).toMatch(/Hallazgos/)
    const r = parseOne(row({ ...base, Hallazgos: 'Cojera leve' }))
    expect(r.ok).toBe(true)
    expect(r.data).toMatchObject({
      event_type: 'revision',
      findings: 'Cojera leve',
      vaccine_name: '',
    })
    expect(r.data).not.toHaveProperty('dose')
  })

  it('a status change needs a known new status', () => {
    const base = {
      'Animal (nombre e identificador)': 'BOV-001',
      'Tipo de evento': 'Cambio de estado',
      'Fecha de aplicación': '2026-03-14',
      Costo: '0',
    }
    expect(parseOne(row(base)).error).toMatch(/Estado nuevo/)
    expect(parseOne(row({ ...base, 'Estado nuevo': 'Fallecido' })).ok).toBe(false)
    const r = parseOne(row({ ...base, 'Estado nuevo': 'En tratamiento' }))
    expect(r.ok).toBe(true)
    expect(r.data?.health_status_after).toBe('en_tratamiento')
  })

  it('keeps the dose rule of up to 3 decimals', () => {
    expect(parseOne(withCell('Dosis aplicada', '"0,125"')).ok).toBe(true)
    expect(parseOne(withCell('Dosis aplicada', '"0,1255"')).ok).toBe(false)
    expect(parseOne(withCell('Dosis aplicada', '0.125')).ok).toBe(false)
  })

  it('refuses a unit outside ml, cc, ui, g', () => {
    expect(parseOne(withCell('Unidad', 'cc')).ok).toBe(true)
    expect(parseOne(withCell('Unidad', 'litros')).error).toMatch(/no reconocida/)
  })

  it('accepts exitoso and reacción only, never pendiente', () => {
    expect(parseOne(withCell('Resultado del tratamiento', 'reacción')).data?.result).toBe(
      'reaccion',
    )
    expect(parseOne(withCell('Resultado del tratamiento', 'Reacción adversa')).data?.result).toBe(
      'reaccion',
    )
    expect(parseOne(withCell('Resultado del tratamiento', 'pendiente')).ok).toBe(false)
  })

  it('uses the shared money rule for Costo', () => {
    expect(parseOne(withCell('Costo', '0')).ok).toBe(true)
    expect(parseOne(withCell('Costo', '"1.500,00"')).ok).toBe(false)
    expect(parseOne(withCell('Costo', '')).error).toMatch(/Columna Costo: vacío/)
  })

  it('refuses an event dated after the animal left the herd, not on or before', () => {
    const exited = {
      ...ctx,
      animals: [{ code: 'BOV-001', facility: 'f1', exitedAt: '2026-03-14' }],
    }
    const at = (day: string) =>
      parseVacunasCsv(`${HEADER}\n${withCell('Fecha de aplicación', day).join(',')}`, exited)
        .rows[0]
    expect(at('2026-03-15').error).toMatch(
      /posterior a la salida del animal del hato \(2026-03-14\)/,
    )
    expect(at('2026-03-14').ok).toBe(true)
    expect(at('2026-03-01').ok).toBe(true)
  })

  it('keeps the animal, future date and duplicate checks', () => {
    expect(parseOne(withCell('Animal (nombre e identificador)', 'BOV-999')).error).toMatch(
      /no existe en tu finca/,
    )
    expect(parseOne(withCell('Fecha de aplicación', '2026-12-01')).error).toMatch(/fecha futura/)
    const result = parseVacunasCsv(`${HEADER}\n${GOOD.join(',')}\n${GOOD.join(',')}`, ctx)
    expect(result.rows[1].ok).toBe(false)
    expect(result.rows[1].error).toMatch(/duplicada de la línea 2/)
  })

  it('requires Animal, Tipo de evento, Aplicada, Veterinario, Horas trabajadas and Costo', () => {
    const res = parseVacunasCsv(
      'Animal,Vacuna,Aplicada,Dosis,Unidad,Resultado,Costo\nBOV-001,Aftosa,2026-03-14,2,ml,exitoso,0',
      ctx,
    )
    expect(res.errors).toEqual([
      "Falta columna 'Tipo de evento'.",
      "Falta columna 'Veterinario'.",
      "Falta columna 'Horas de trabajo'.",
    ])
    expect(parseVacunasCsv('Animal,Vacuna\nBOV-001,Aftosa', ctx).errors).toContain(
      "Falta columna 'Fecha de aplicación'.",
    )
  })

  it('still reads files with the old header names', () => {
    const old =
      'Animal,Tipo,Vacuna,Fecha_aplicacion,Fecha_vencimiento,Proxima_aplicada,Dosis,Unidad,Resultado,Responsable,hours_worked,Costo'
    const res = parseVacunasCsv(
      `${old}\nBOV-001,Vacunación,Aftosa,2026-03-14,2027-03-14,Sí,2,ml,exitoso,ana@finca.co,2,25000`,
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

  it('resolves Veterinario by name or email to the user id, and refuses an unknown or ambiguous one', () => {
    const vets = [
      { id: 'user-1', name: 'Dra. Ana Pérez', email: 'ana@finca.co' },
      { id: 'user-2', name: 'Luis Gómez', email: 'luis@finca.co' },
    ]
    const parse = (name: string, extraVets = vets) =>
      parseVacunasCsv(`${HEADER}\n${withCell('Veterinario', name).join(',')}`, {
        ...ctx,
        vets: extraVets,
      }).rows[0]
    expect(parse('dra. ana perez').data?.responsible).toBe('user-1')
    expect(parse('ana@finca.co').data?.responsible).toBe('user-1')
    expect(parse('').error).toMatch(/Veterinario: vacío/)
    const bad = parse('Juan')
    expect(bad.ok).toBe(false)
    expect(bad.error).toContain('Columna Veterinario: "Juan" no es un usuario de tu finca')
    const dup = parse('Dra. Ana Pérez', [
      ...vets,
      { id: 'user-3', name: 'Dra. Ana Pérez', email: 'ana2@finca.co' },
    ])
    expect(dup.ok).toBe(false)
    expect(dup.error).toContain('hay 2 usuarios llamados "Dra. Ana Pérez"')
  })

  it('links Animal by name to its code and refuses a duplicate name', () => {
    const namedCtx = {
      ...ctx,
      animals: [
        { code: 'BOV-001', name: 'Lola', facility: 'f1' },
        { code: 'BOV-002', name: 'Rosa', facility: 'f1' },
      ],
    }
    const row = parseVacunasCsv(
      `${HEADER}\n${withCell('Animal (nombre e identificador)', 'lola').join(',')}`,
      namedCtx,
    ).rows[0]
    expect(row.ok).toBe(true)
    expect(row.data?.animal_code).toBe('BOV-001')
    expect(row.hints?.[VAC_COLUMNS.indexOf('Animal (nombre e identificador)')]).toBe('BOV-001')
    expect(row.hints?.[VAC_COLUMNS.indexOf('Vacuna o medicamento')]).toBe('INS-001')
    const dup = parseVacunasCsv(
      `${HEADER}\n${withCell('Animal (nombre e identificador)', 'Lola').join(',')}`,
      {
        ...namedCtx,
        animals: [...namedCtx.animals, { code: 'BOV-003', name: 'Lola', facility: 'f1' }],
      },
    ).rows[0]
    expect(dup.ok).toBe(false)
    expect(dup.error).toContain('hay 2 animales llamados "Lola" (BOV-001, BOV-003)')
  })
})

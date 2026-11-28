import { describe, expect, it, vi } from 'vitest'
import { isValidElement } from 'react'
import {
  CSV_EXPORT_HEADERS,
  CSV_HEADERS,
  cropCsvTemplate,
  cropsToCsv,
  parseCropsCsv,
} from '@/features/cultivos/cultivosCsv'
import { CROP_CSV_SPECS, cropImportSpecs } from '@/features/cultivos/importSpecs'
import { MONEY_RULE } from '@/components/shared/importCommon'
import { csvEscape, parseCsvText } from '@/lib/csv'
import type { Crop } from '@/features/cultivos/types'

/** The required columns, in any order the parser accepts. */
const H = 'ID,Nombre,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento,Ubicación'
/** A good row for `H`: a cereal, so its ID is CER-NNN. */
const row = (code = 'CER-001', over: Partial<Record<string, string>> = {}) =>
  [
    code,
    over.name ?? 'Maíz',
    over.type ?? 'Cereales',
    over.variety ?? 'Amarillo',
    over.area ?? '1',
    over.date ?? '2026-01-15',
    over.plantingCost ?? '0',
    over.maintenanceCost ?? '0',
    over.location ?? 'Lote 1',
  ].join(',')

describe('parseCropsCsv', () => {
  it('reads the Spanish headers and normalizes the type written as a label', () => {
    // An Estado column (files from before the cycle closure) is ignored: an imported
    // crop starts its cycle.
    const { rows, errors } = parseCropsCsv(
      'ID,Nombre,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento,Estado,Ubicación,Notas\n' +
        'FRU-001,Plátano,Frutales,Hartón,"2,50",2026-01-15,0,0,Cosechado,Lote 3,Lote norte',
    )
    expect(errors).toEqual([])
    expect(rows).toHaveLength(1)
    expect(rows[0].ok).toBe(true)
    expect(rows[0].data).toEqual({
      code: 'FRU-001',
      name: 'Plátano',
      type: 'frutales',
      variety: 'Hartón',
      area_hectares: '2.50',
      planting_date: '2026-01-15',
      planting_cost: '0',
      maintenance_cost: '0',
      location: 'Lote 3',
      facility: null,
      status: 'cosechado',
      note: 'Lote norte',
    })
    // The preview shows the labels, in the order of the module's columns.
    expect(rows[0].cells).toEqual([
      'FRU-001',
      'Plátano',
      'Frutales',
      'Hartón',
      '2026-01-15',
      '2,50',
      '0',
      '0',
      'Lote 3',
      '',
      'Cosechado',
      '',
      '',
      '',
      '',
      '',
      'Lote norte',
    ])
  })

  it('takes a category by its label or its value, with or without capitals and accents', () => {
    const { rows, errors } = parseCropsCsv(
      `${H}\n${row('BEB-001', { type: 'Cultivos para bebidas' })}\n${row('BEB-002', { type: ' bebidas ' })}\n${row('RAI-001', { type: 'raices y tuberculos' })}`,
    )
    expect(errors).toEqual([])
    expect(rows.map((r) => r.data?.type)).toEqual(['bebidas', 'bebidas', 'raices'])
    expect(rows[2].cells[2]).toBe('Raíces y tubérculos')
  })

  it('reads an old species type as its category, and as the name when the row has none', () => {
    const { rows } = parseCropsCsv(
      `${H}\n${row('FRU-001', { type: 'Plátano', name: '' })}\n${row('BEB-001', { type: 'cafe', name: 'Café castillo' })}`,
    )
    expect(rows.map((r) => r.ok)).toEqual([true, true])
    expect(rows[0].data).toMatchObject({ type: 'frutales', name: 'Plátano' })
    expect(rows[1].data).toMatchObject({ type: 'bebidas', name: 'Café castillo' })
  })

  it('requires the ID as PREFIJO-NNN, with the prefix of its Tipo', () => {
    const { rows } = parseCropsCsv(
      `${H}\n${row('CER-001')}\n${row('CER-1')}\n${row('PLA-001')}\n${row('FRU-002')}`,
    )
    expect(rows.map((r) => r.ok)).toEqual([true, false, false, false])
    expect(rows[1].error).toBe(
      'Columna Identificador único: "CER-1" formato inválido: debe ser PREFIJO-NNN (ej: CER-001)',
    )
    expect(rows[2].error).toBe(
      'Columna Identificador único: prefijo "PLA" no corresponde al tipo "Cereales": esperado "CER"',
    )
    expect(rows[3].error).toBe(
      'Columna Identificador único: prefijo "FRU" no corresponde al tipo "Cereales": esperado "CER"',
    )
  })

  it('lists every category with its examples in the import guide', () => {
    const rule = CROP_CSV_SPECS.find((s) => s.col === 'Tipo de cultivo')?.rule
    expect(rule?.format).toBe('Una opción de la lista')
    expect(rule?.values?.every((v) => isValidElement(v))).toBe(true)
    expect(rule?.values).toHaveLength(13)
  })

  it('still accepts the API field names as headers', () => {
    const { rows, errors } = parseCropsCsv(
      'code,name,type,variety,area_hectares,planting_date,planting_cost,maintenance_cost,location\nCER-001,Maíz,cereales,Hartón,"2,5",2026-01-15,0,0,Lote 1',
    )
    expect(errors).toEqual([])
    expect(rows[0].data).toMatchObject({ code: 'CER-001', location: 'Lote 1' })
  })

  it('keeps a quoted cell with a comma in it', () => {
    const { rows } = parseCropsCsv(`${H},Notas\n${row()},"Lote, norte"`)
    expect(rows[0].data?.note).toBe('Lote, norte')
  })

  it('reports the missing required columns as problems of the whole file', () => {
    const result = parseCropsCsv('Codigo,Tipo\nA,cereales')
    expect(result.rows).toEqual([])
    expect(result.errors).toEqual([
      "Falta columna 'Nombre del cultivo'.",
      "Falta columna 'Variedad'.",
      "Falta columna 'Fecha de siembra'.",
      "Falta columna 'Área sembrada'.",
      "Falta columna 'Costo de siembra'.",
      "Falta columna 'Costo de mantenimiento'.",
      "Falta columna 'Ubicación'.",
    ])
  })

  it('requires Nombre, Variedad and Ubicación', () => {
    const { rows, errors } = parseCropsCsv(
      `${H},Estado\n${row('CER-001', { variety: '' })},\n${row('CER-002', { name: '', location: '' })},\n${row('CER-003')},`,
    )
    expect(errors).toEqual([])
    expect(rows[0].error).toBe('Columna Variedad: vacío (requerido)')
    expect(rows[1].error).toContain('Columna Nombre del cultivo: vacío (requerido)')
    expect(rows[1].error).toContain('Columna Ubicación: vacío (requerido)')
    expect(rows[2].ok).toBe(true)
  })

  it('reads the Ubicación header without its accent too', () => {
    const { rows, errors } = parseCropsCsv(`${H.replace('Ubicación', 'Ubicacion')}\n${row()}`)
    expect(errors).toEqual([])
    expect(rows[0].data?.location).toBe('Lote 1')
  })

  it('reports an empty file', () => {
    expect(parseCropsCsv('').errors[0]).toMatch(/vacío/)
    expect(parseCropsCsv(H).errors[0]).toMatch(/vacío/)
  })

  it('flags each bad row with every reason and keeps the good ones importable', () => {
    const { rows } = parseCropsCsv(
      `${H},Estado\n${row()},\n${row('CER-002', { type: 'trigo', area: 'abc', date: '15/01/2026' })},raro`,
    )
    expect(rows[0].ok).toBe(true)
    expect(rows[1].ok).toBe(false)
    expect(rows[1].line).toBe(3)
    expect(rows[1].data).toBeUndefined()
    expect(rows[1].error).toContain('Columna Tipo de cultivo: "trigo" no reconocido')
    expect(rows[1].error).toContain('Columna Área sembrada: "abc"')
    expect(rows[1].error).toContain('Columna Siembra: "15/01/2026" debe ser YYYY-MM-DD')
    expect(rows[1].error).toContain('Columna Estado: "raro" no reconocido')
  })

  it('rejects an area of zero, more than two decimals and a future or impossible date', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-15T12:00:00-05:00'))
    try {
      const { rows } = parseCropsCsv(
        [
          H,
          row('CER-001', { area: '0' }),
          row('CER-002', { area: '1.234' }),
          row('CER-003', { date: '2026-06-16' }),
          row('CER-004', { date: '2026-02-30' }),
        ].join('\n'),
      )
      expect(rows.map((r) => r.ok)).toEqual([false, false, false, false])
      expect(rows[0].error).toMatch(/Área sembrada/)
      expect(rows[1].error).toMatch(/Área sembrada/)
      expect(rows[2].error).toMatch(/futura/)
      expect(rows[3].error).toMatch(/YYYY-MM-DD/)
    } finally {
      vi.useRealTimers()
    }
  })

  it('flags a code already in the system and one repeated inside the file', () => {
    const { rows } = parseCropsCsv([H, row('CER-001'), row('CER-002'), row('CER-002')].join('\n'), {
      existingCodes: ['CER-001'],
    })
    expect(rows.map((r) => r.ok)).toEqual([false, true, false])
    expect(rows[0].error).toMatch(/duplicado/)
    expect(rows[2].error).toMatch(/duplicado/)
  })

  it('resolves Sede by registered name; empty means the active one only with a single facility', () => {
    const header = `${H},Sede\n`
    const one = [{ id: 'f-1', name: 'Finca Norte', is_active: true }]
    const { rows } = parseCropsCsv(
      header + `${row('CER-001')},finca norte\n${row('CER-002')},\n${row('CER-003')},Otra`,
      { facilities: one },
    )
    expect(rows[0].data?.facility).toBe('f-1')
    // The preview shows the registered spelling.
    expect(rows[0].cells[CSV_HEADERS.indexOf('Sede')]).toBe('Finca Norte')
    expect(rows[1].ok).toBe(true)
    expect(rows[1].data?.facility).toBeNull()
    expect(rows[2].ok).toBe(false)
    expect(rows[2].error).toBe(
      'Columna Sede: "Otra" no es una sede registrada. Sedes registradas: Finca Norte',
    )

    const several = [...one, { id: 'f-2', name: 'Finca Sur', is_active: true }]
    const multi = parseCropsCsv(header + `${row('CER-001')},\n${row('CER-002')},Finca Sur`, {
      facilities: several,
    }).rows
    expect(multi[0].ok).toBe(false)
    expect(multi[0].error).toBe(
      'Columna Sede: vacía. Con más de una sede debes indicar la del cultivo',
    )
    expect(multi[1].data?.facility).toBe('f-2')

    // An inactive facility does not count: one active one still fills an empty cell.
    const oneActive = [...one, { id: 'f-3', name: 'Vieja', is_active: false }]
    expect(parseCropsCsv(header + `${row()},`, { facilities: oneActive }).rows[0].ok).toBe(true)
  })

  it('enforces the length limits of the API', () => {
    const { rows } = parseCropsCsv(
      `${H}\n${row('CER-001', { name: 'n'.repeat(101), variety: 'v'.repeat(101), location: 'l'.repeat(101) })}`,
    )
    expect(rows[0].error).toContain('Columna Nombre del cultivo: máximo 100 caracteres')
    expect(rows[0].error).toContain('Columna Variedad: máximo 100 caracteres')
    expect(rows[0].error).toContain('Columna Ubicación: máximo 100 caracteres')
  })

  it('ignores a byte order mark at the start of the file', () => {
    const { rows, errors } = parseCropsCsv(`\uFEFF${H}\n${row()}`)
    expect(errors).toEqual([])
    expect(rows[0].ok).toBe(true)
  })

  it('reads both costs with the shared money rule: 0 and a decimal comma, nothing else', () => {
    const cost = (code: string, plantingCost: string, maintenanceCost: string) =>
      row(code, { plantingCost, maintenanceCost })
    const { rows } = parseCropsCsv(
      [
        H,
        cost('CER-001', '0', '0'),
        cost('CER-002', '"1500,50"', '200'),
        cost('CER-003', '', '10'),
        cost('CER-004', '-5', 'abc'),
        cost('CER-005', '1500.50', '1.500'),
        cost('CER-006', '$100', '1.234'),
      ].join('\n'),
    )
    expect(rows.map((r) => r.ok)).toEqual([true, true, false, false, false, false])
    expect(rows[1].data?.planting_cost).toBe('1500.5')
    expect(rows[2].error).toContain(
      'Columna Costo de siembra: vacío (requerido). Escribe 0 si no tuvo costo',
    )
    expect(rows[3].error).toContain('Costo de siembra')
    expect(rows[3].error).toContain('Costo de mantenimiento')
    // A dot is never guessed: 1.500 is neither 1500 nor 1.5.
    expect(rows[4].error).toContain(
      `Columna Costo de siembra: "1500.50" no es válido. ${MONEY_RULE}`,
    )
    expect(rows[4].error).toContain('Columna Costo de mantenimiento: "1.500" no es válido')
    expect(rows[5].error).toContain('"$100"')
    expect(rows[5].error).toContain('"1.234"')
  })

  it('reads "ID", the old "Codigo"/"Código" and the API "code" as the same column', () => {
    for (const h of ['Identificador único', 'Codigo', 'Código', 'code']) {
      const { rows, errors } = parseCropsCsv(`${H.replace('Identificador único', h)}\n${row()}`)
      expect(errors, h).toEqual([])
      expect(rows[0].data?.code, h).toBe('CER-001')
    }
    expect(parseCropsCsv('Tipo,Variedad\ncereales,x').errors[0]).toBe(
      "Falta columna 'Identificador único'.",
    )
    const { rows } = parseCropsCsv(`${H}\n${row('')}`)
    expect(rows[0].error).toBe('Columna Identificador único: vacío (requerido)')
  })

  it('parses its own template without a single error, with one facility or several', () => {
    const facilities = [
      { id: 'f-1', name: 'Finca Norte', is_active: true },
      { id: 'f-2', name: 'Finca Sur', is_active: true },
    ]
    for (const list of [[], facilities.slice(0, 1), facilities]) {
      const t = cropCsvTemplate(list.map((f) => f.name))
      const csv = [t.headers, ...t.rows].map((r) => r.map(csvEscape).join(',')).join('\n')
      const { rows, errors } = parseCropsCsv(csv, { facilities: list, today: '2026-06-01' })
      expect(errors).toEqual([])
      expect(rows).toHaveLength(2)
      expect(rows.every((r) => r.ok)).toBe(true)
      expect(rows[0].data?.facility).toBe(list[0]?.id ?? null)
    }
  })
})

describe('crop CSV documentation', () => {
  it('lists the columns in the order of the Cultivos table, costs next to the area', () => {
    expect([...CSV_HEADERS]).toEqual([
      'Identificador único',
      'Nombre del cultivo',
      'Tipo de cultivo',
      'Variedad',
      'Fecha de siembra',
      'Área sembrada',
      'Costo de siembra',
      'Costo de mantenimiento',
      'Ubicación',
      'Sede',
      'Estado',
      'Motivo de cierre',
      'Fecha de cierre',
      'Causa de pérdida',
      'Nota de cierre',
      'Área perdida',
      'Fecha de creación',
      'Notas del cultivo',
    ])
    expect(CROP_CSV_SPECS.map((s) => s.col)).toEqual([...CSV_HEADERS])
    expect(cropCsvTemplate().headers).toEqual(CSV_HEADERS)
    expect(cropCsvTemplate().filename).toBe('plantilla-cultivos.csv')
    expect(CROP_CSV_SPECS.filter((s) => s.required).map((s) => s.col)).toEqual([
      'Identificador único',
      'Nombre del cultivo',
      'Tipo de cultivo',
      'Variedad',
      'Fecha de siembra',
      'Área sembrada',
      'Costo de siembra',
      'Costo de mantenimiento',
      'Ubicación',
      'Sede',
    ])
    const template = cropCsvTemplate()
    const createdAt = CSV_HEADERS.indexOf('Fecha de creación')
    expect(template.rows.map((row) => row[createdAt])).toEqual(['', ''])
  })

  it('uses the shared money and Sede rules in the spec table', () => {
    const specs = cropImportSpecs(['Finca Norte'])
    for (const col of ['Costo de siembra', 'Costo de mantenimiento']) {
      expect(specs.find((s) => s.col === col)?.rule?.format, col).toBe('0,00')
    }
    const sede = specs.find((s) => s.col === 'Sede')
    expect(sede).toMatchObject({ type: 'option', required: true, ex: 'Finca Norte' })
  })
})

describe('cropsToCsv', () => {
  const crop: Crop = {
    id: 'c1',
    code: 'FRU-001',
    type: 'frutales',
    name: 'Plátano',
    variety: 'Hartón',
    area_hectares: '2.50',
    planting_date: '2026-01-15',
    planting_cost: '450000',
    maintenance_cost: '0',
    status: 'activo',
    close_reason: null,
    closed_at: null,
    loss_cause: '',
    close_note: '',
    partial_losses: [],
    location: 'Lote 3',
    facility: null,
    created_at: '2026-11-17T10:00:00Z',
    note: 'Lote, norte',
  }

  it('writes the columns the import reads, so an export can be imported back', () => {
    const csv = cropsToCsv([{ ...crop, facility: 'f-1' }], new Map([['f-1', 'Finca Norte']]))
    expect(csv.split('\n')[0]).toBe(CSV_EXPORT_HEADERS.join(','))
    expect([...CSV_EXPORT_HEADERS]).toEqual([...CSV_HEADERS])
    const { rows } = parseCropsCsv(csv, {
      facilities: [
        { id: 'f-1', name: 'Finca Norte' },
        { id: 'f-2', name: 'Finca Sur' },
      ],
    })
    expect(rows[0].ok).toBe(true)
    expect(rows[0].data).toMatchObject({
      code: 'FRU-001',
      type: 'frutales',
      name: 'Plátano',
      area_hectares: '2.50',
      planting_cost: '450000',
      maintenance_cost: '0',
      location: 'Lote 3',
      facility: 'f-1',
      note: 'Lote, norte',
    })
  })
})

describe('cropsToCsv and the cycle', () => {
  it('adds how the cycle ended, and the file imports back with it', () => {
    const closed: Crop = {
      id: 'c2',
      code: 'CER-001',
      type: 'cereales',
      name: 'Maíz',
      variety: 'ICA',
      area_hectares: '3.00',
      planting_date: '2026-01-10',
      planting_cost: '0',
      maintenance_cost: '0',
      status: 'perdido',
      close_reason: 'perdida_total',
      closed_at: '2026-05-01',
      loss_cause: 'clima',
      close_note: 'Granizada',
      partial_losses: [{ date: '2026-03-01', area_hectares: '0.50', cause: 'clima', note: '' }],
      location: 'Lote 1',
      facility: null,
      note: '',
    }
    const csv = cropsToCsv([closed])
    const cells = parseCsvText(csv)[1]
    const at = (h: (typeof CSV_EXPORT_HEADERS)[number]) => cells[CSV_EXPORT_HEADERS.indexOf(h)]
    expect(at('Estado')).toBe('Perdido')
    expect(at('Motivo de cierre')).toBe('Pérdida total')
    expect(at('Fecha de cierre')).toBe('2026-05-01')
    expect(at('Causa de pérdida')).toBe('Clima')
    expect(at('Nota de cierre')).toBe('Granizada')
    expect(at('Área perdida')).toBe('2026-03-01|0,50|Clima')
    expect(at('Área sembrada')).toBe('3,00')
    // The exported file imports back as it was: closed, with its partial loss.
    const { rows } = parseCropsCsv(csv, { today: '2026-06-01' })
    expect(rows[0].error).toBe('')
    expect(rows[0].data).toMatchObject({
      area_hectares: '3.00',
      close_reason: 'perdida_total',
      closed_at: '2026-05-01',
      loss_cause: 'clima',
      close_note: 'Granizada',
      partial_losses: [{ date: '2026-03-01', area_hectares: '0.50', cause: 'clima', note: '' }],
    })
  })
})

describe('the cycle and the decimals of a crop import', () => {
  const HC = `${H},MotivoCierre,FechaCierre,CausaPerdida,NotasCierre,PerdidasParciales`
  const parse = (closure: string, opts: Record<string, never> = {}, area = '"2,50"') =>
    parseCropsCsv(`${HC}\n${row('CER-001', { area })},${closure}`, { today: '2026-06-01', ...opts })
      .rows[0]

  it('reads the area with a comma only', () => {
    expect(parse(',,,,').ok).toBe(true)
    expect(parse(',,,,', {}, '2.50').error).toContain('con coma')
  })

  it('imports a closed cycle closed, with the rules of the close form', () => {
    expect(parse('Pérdida total,2026-05-01,Clima,,').data).toMatchObject({
      close_reason: 'perdida_total',
      closed_at: '2026-05-01',
      loss_cause: 'clima',
    })
    expect(parse('Cosecha final,,,,').error).toContain('Columna FechaCierre: vacía')
    expect(parse('Pérdida total,2026-05-01,,,').error).toContain('Columna CausaPerdida: vacía')
    expect(parse('Cosecha final,2026-05-01,Clima,,').error).toContain('solo va con el motivo')
    expect(parse('Otro,2026-05-01,,,').error).toContain('Columna NotasCierre: vacía')
    expect(parse('Cosecha final,2025-12-01,,,').error).toContain('anterior a la siembra')
    expect(parse(',2026-05-01,,,').error).toContain('Columna MotivoCierre: vacía')
  })

  it('reads each partial loss and refuses the ones that cannot be', () => {
    const ok = parse(',,,,"2026-02-01|0,5|Clima|Granizo; 2026-03-01|0,25|Plaga o enfermedad"')
    expect(ok.data?.partial_losses).toEqual([
      { date: '2026-02-01', area_hectares: '0.50', cause: 'clima', note: 'Granizo' },
      { date: '2026-03-01', area_hectares: '0.25', cause: 'plaga_enfermedad', note: '' },
    ])
    expect(parse(',,,,"2026-02-01|0,5|Viento"').error).toContain('causa "Viento" no reconocida')
    expect(parse(',,,,"2025-12-01|0,5|Clima"').error).toContain('anterior a la siembra')
    expect(parse(',,,,"2026-02-01|3|Clima"').error).toContain('suman el área sembrada')
  })
})

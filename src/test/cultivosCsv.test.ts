import { describe, expect, it, vi } from 'vitest'
import { isValidElement } from 'react'
import {
  CROP_CSV_SPECS,
  CSV_HEADERS,
  cropCsvTemplate,
  cropImportSpecs,
  cropsToCsv,
  parseCropsCsv,
} from '@/features/cultivos/cultivosCsv'
import { MONEY_RULE } from '@/components/shared/importCommon'
import type { Crop } from '@/features/cultivos/types'

describe('parseCropsCsv', () => {
  it('reads the Spanish headers and normalizes type and status written as labels', () => {
    const { rows, errors } = parseCropsCsv(
      'Codigo,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento,Estado,Notas\n' +
        'PLA-001,Plátano,Hartón,2.50,2026-01-15,0,0,Cosechado,Lote norte',
    )
    expect(errors).toEqual([])
    expect(rows).toHaveLength(1)
    expect(rows[0].ok).toBe(true)
    expect(rows[0].data).toEqual({
      code: 'PLA-001',
      type: 'platano',
      variety: 'Hartón',
      area_hectares: '2.50',
      planting_date: '2026-01-15',
      planting_cost: '0',
      maintenance_cost: '0',
      status: 'cosechado',
      facility: null,
      note: 'Lote norte',
    })
    // The preview shows the labels, in the order of the module's columns.
    expect(rows[0].cells).toEqual([
      'PLA-001',
      'Plátano',
      'Hartón',
      '2026-01-15',
      '2.50',
      'Cosechado',
      '',
      'Lote norte',
      '0',
      '0',
    ])
  })

  it('recognizes Hortalizas with or without capitals and sends the hortalizas code', () => {
    const { rows, errors } = parseCropsCsv(
      'Codigo,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento\nHOR-001,Hortalizas,Hartón,0.5,2026-02-01,0,0\nHOR-002, HORTALIZAS ,Hartón,1,2026-02-02,0,0',
    )
    expect(errors).toEqual([])
    expect(rows.map((r) => r.data?.type)).toEqual(['hortalizas', 'hortalizas'])
    expect(rows[0].cells[1]).toBe('Hortalizas')
  })

  it('lists Hortalizas among the accepted types of the import guide', () => {
    const note = CROP_CSV_SPECS.find((s) => s.col === 'Tipo')?.note
    expect(isValidElement<{ items: string[] }>(note) && note.props.items).toContain('Hortalizas')
  })

  it('still accepts the API field names as headers and defaults the status to activo', () => {
    const { rows, errors } = parseCropsCsv(
      'code,type,variety,area_hectares,planting_date,planting_cost,maintenance_cost\nPLA-001,platano,Hartón,2.5,2026-01-15,0,0',
    )
    expect(errors).toEqual([])
    expect(rows[0].data).toMatchObject({ code: 'PLA-001', status: 'activo', variety: 'Hartón' })
  })

  it('keeps a quoted cell with a comma in it', () => {
    const { rows } = parseCropsCsv(
      'Codigo,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento,Notas\nPLA-001,platano,Hartón,1,2026-01-15,0,0,"Lote, norte"',
    )
    expect(rows[0].data?.note).toBe('Lote, norte')
  })

  it('reports the missing required columns as problems of the whole file', () => {
    const result = parseCropsCsv('Codigo,Tipo\nA,platano')
    expect(result.rows).toEqual([])
    expect(result.errors).toEqual([
      "Falta columna 'Variedad'.",
      "Falta columna 'Siembra'.",
      "Falta columna 'Hectareas'.",
      "Falta columna 'CostoSiembra'.",
      "Falta columna 'CostoMantenimiento'.",
    ])
  })

  it('requires Variedad: a row without it is rejected with a readable error, Estado stays optional', () => {
    const { rows, errors } = parseCropsCsv(
      'Codigo,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento,Estado\n' +
        'A-1,maiz,,1,2026-01-15,0,0,\n' +
        'A-2,maiz,Criollo,1,2026-01-15,0,0,',
    )
    expect(errors).toEqual([])
    expect(rows[0].ok).toBe(false)
    expect(rows[0].error).toBe('Columna Variedad: vacío (requerido)')
    expect(rows[1].ok).toBe(true)
    expect(rows[1].data?.status).toBe('activo')
  })

  it('reports an empty file', () => {
    expect(parseCropsCsv('').errors[0]).toMatch(/vacío/)
    expect(
      parseCropsCsv('Codigo,Tipo,Hectareas,Siembra,CostoSiembra,CostoMantenimiento').errors[0],
    ).toMatch(/vacío/)
  })

  it('flags each bad row with every reason and keeps the good ones importable', () => {
    const { rows } = parseCropsCsv(
      'Codigo,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento,Estado\n' +
        'PLA-001,platano,Hartón,2.5,2026-01-15,0,0,\n' +
        'X-1,trigo,Hartón,abc,15/01/2026,0,0,raro',
    )
    expect(rows[0].ok).toBe(true)
    expect(rows[1].ok).toBe(false)
    expect(rows[1].line).toBe(3)
    expect(rows[1].data).toBeUndefined()
    expect(rows[1].error).toContain('Columna Tipo: "trigo" no reconocido')
    expect(rows[1].error).toContain('Columna Hectareas: "abc"')
    expect(rows[1].error).toContain('Columna Siembra: "15/01/2026" debe ser YYYY-MM-DD')
    expect(rows[1].error).toContain('Columna Estado: "raro" no reconocido')
  })

  it('rejects an area of zero, more than two decimals and a future or impossible date', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-06-15T12:00:00-05:00'))
    try {
      const { rows } = parseCropsCsv(
        'Codigo,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento\n' +
          'A-1,maiz,Hartón,0,2026-01-15,0,0\n' +
          'A-2,maiz,Hartón,1.234,2026-01-15,0,0\n' +
          'A-3,maiz,Hartón,1,2026-06-16,0,0\n' +
          'A-4,maiz,Hartón,1,2026-02-30,0,0',
      )
      expect(rows.map((r) => r.ok)).toEqual([false, false, false, false])
      expect(rows[0].error).toMatch(/Hectareas/)
      expect(rows[1].error).toMatch(/Hectareas/)
      expect(rows[2].error).toMatch(/futura/)
      expect(rows[3].error).toMatch(/YYYY-MM-DD/)
    } finally {
      vi.useRealTimers()
    }
  })

  it('flags a code already in the system and one repeated inside the file', () => {
    const { rows } = parseCropsCsv(
      'Codigo,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento\n' +
        'CUL-001,maiz,Hartón,1,2026-01-15,0,0\n' +
        'NEW-1,maiz,Hartón,1,2026-01-15,0,0\n' +
        'new-1,maiz,Hartón,1,2026-01-15,0,0',
      { existingCodes: ['CUL-001'] },
    )
    expect(rows.map((r) => r.ok)).toEqual([false, true, false])
    expect(rows[0].error).toMatch(/duplicado/)
    expect(rows[2].error).toMatch(/duplicado/)
  })

  it('resolves Sede by registered name; empty means the active one only with a single facility', () => {
    const header = 'ID,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento,Sede\n'
    const one = [{ id: 'f-1', name: 'Finca Norte', is_active: true }]
    const { rows } = parseCropsCsv(
      header +
        'A-1,maiz,Hartón,1,2026-01-15,0,0,finca norte\n' +
        'A-2,maiz,Hartón,1,2026-01-15,0,0,\n' +
        'A-3,maiz,Hartón,1,2026-01-15,0,0,Otra',
      { facilities: one },
    )
    expect(rows[0].data?.facility).toBe('f-1')
    // The preview shows the registered spelling.
    expect(rows[0].cells[6]).toBe('Finca Norte')
    expect(rows[1].ok).toBe(true)
    expect(rows[1].data?.facility).toBeNull()
    expect(rows[2].ok).toBe(false)
    expect(rows[2].error).toBe(
      'Columna Sede: "Otra" no es una sede registrada. Sedes registradas: Finca Norte',
    )

    const several = [...one, { id: 'f-2', name: 'Finca Sur', is_active: true }]
    const multi = parseCropsCsv(
      header + 'A-1,maiz,Hartón,1,2026-01-15,0,0,\nA-2,maiz,Hartón,1,2026-01-15,0,0,Finca Sur',
      { facilities: several },
    ).rows
    expect(multi[0].ok).toBe(false)
    expect(multi[0].error).toBe(
      'Columna Sede: vacía. Con más de una sede debes indicar la del cultivo',
    )
    expect(multi[1].data?.facility).toBe('f-2')

    // An inactive facility does not count: one active one still fills an empty cell.
    const oneActive = [...one, { id: 'f-3', name: 'Vieja', is_active: false }]
    expect(
      parseCropsCsv(header + 'A-1,maiz,Hartón,1,2026-01-15,0,0,', { facilities: oneActive }).rows[0]
        .ok,
    ).toBe(true)
  })

  it('enforces the length limits of the API', () => {
    const { rows } = parseCropsCsv(
      `Codigo,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento\n${'C'.repeat(51)},maiz,${'v'.repeat(101)},1,2026-01-15,0,0`,
    )
    expect(rows[0].error).toContain('Columna ID')
    expect(rows[0].error).toContain('Variedad')
  })

  it('ignores a byte order mark at the start of the file', () => {
    const { rows, errors } = parseCropsCsv(
      '\uFEFFCodigo,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento\nA-1,maiz,Hartón,1,2026-01-15,0,0',
    )
    expect(errors).toEqual([])
    expect(rows[0].ok).toBe(true)
  })

  it('reads both costs with the shared money rule: 0 and a decimal point, nothing else', () => {
    const { rows } = parseCropsCsv(
      'Codigo,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento\n' +
        'A-1,maiz,Hartón,1,2026-01-15,0,0\n' +
        'A-2,maiz,Hartón,1,2026-01-15,1500.50,200\n' +
        'A-3,maiz,Hartón,1,2026-01-15,,10\n' +
        'A-4,maiz,Hartón,1,2026-01-15,-5,abc\n' +
        'A-5,maiz,Hartón,1,2026-01-15,"1500,50",1.500\n' +
        'A-6,maiz,Hartón,1,2026-01-15,$100,1.234',
    )
    expect(rows.map((r) => r.ok)).toEqual([true, true, false, false, false, false])
    expect(rows[1].data?.planting_cost).toBe('1500.5')
    expect(rows[2].error).toContain(
      'Columna CostoSiembra: vacío (requerido). Escribe 0 si no tuvo costo',
    )
    expect(rows[3].error).toContain('CostoSiembra')
    expect(rows[3].error).toContain('CostoMantenimiento')
    // A comma or thousands dot is never guessed: 1.500 is not read as 1.5.
    expect(rows[4].error).toContain(`Columna CostoSiembra: "1500,50" no es válido. ${MONEY_RULE}`)
    expect(rows[4].error).toContain('Columna CostoMantenimiento: "1.500" no es válido')
    expect(rows[5].error).toContain('"$100"')
    expect(rows[5].error).toContain('"1.234"')
  })

  it('reads "ID", the old "Codigo"/"Código" and the API "code" as the same column', () => {
    for (const h of ['ID', 'Codigo', 'Código', 'code']) {
      const { rows, errors } = parseCropsCsv(
        `${h},Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento\nA-1,maiz,Hartón,1,2026-01-15,0,0`,
      )
      expect(errors, h).toEqual([])
      expect(rows[0].data?.code, h).toBe('A-1')
    }
    expect(parseCropsCsv('Tipo,Variedad\nmaiz,x').errors[0]).toBe("Falta columna 'ID'.")
    const { rows } = parseCropsCsv(
      'ID,Tipo,Variedad,Hectareas,Siembra,CostoSiembra,CostoMantenimiento\n,maiz,Hartón,1,2026-01-15,0,0',
    )
    expect(rows[0].error).toBe('Columna ID: vacío (requerido)')
  })

  it('parses its own template without a single error, with one facility or several', () => {
    const facilities = [
      { id: 'f-1', name: 'Finca Norte', is_active: true },
      { id: 'f-2', name: 'Finca Sur', is_active: true },
    ]
    for (const list of [[], facilities.slice(0, 1), facilities]) {
      const t = cropCsvTemplate(list.map((f) => f.name))
      const csv = [t.headers, ...t.rows].map((r) => r.join(',')).join('\n')
      const { rows, errors } = parseCropsCsv(csv, { facilities: list })
      expect(errors).toEqual([])
      expect(rows).toHaveLength(2)
      expect(rows.every((r) => r.ok)).toBe(true)
      expect(rows[0].data?.facility).toBe(list[0]?.id ?? null)
    }
  })
})

describe('crop CSV documentation', () => {
  it('lists the columns in the order of the Cultivos table, costs last', () => {
    expect([...CSV_HEADERS]).toEqual([
      'ID',
      'Tipo',
      'Variedad',
      'Siembra',
      'Hectareas',
      'Estado',
      'Sede',
      'Notas',
      'CostoSiembra',
      'CostoMantenimiento',
    ])
    expect(CROP_CSV_SPECS.map((s) => s.col)).toEqual([...CSV_HEADERS])
    expect(cropCsvTemplate().headers).toEqual(CSV_HEADERS)
    expect(cropCsvTemplate().filename).toBe('plantilla-cultivos.csv')
    expect(CROP_CSV_SPECS.filter((s) => s.required).map((s) => s.col)).toEqual([
      'ID',
      'Tipo',
      'Variedad',
      'Siembra',
      'Hectareas',
      'CostoSiembra',
      'CostoMantenimiento',
    ])
  })

  it('uses the shared money and Sede rules in the spec table', () => {
    const specs = cropImportSpecs(['Finca Norte'])
    for (const col of ['CostoSiembra', 'CostoMantenimiento']) {
      expect(specs.find((s) => s.col === col)?.note, col).toBe(MONEY_RULE)
    }
    const sede = specs.find((s) => s.col === 'Sede')
    expect(sede).toMatchObject({ type: 'option', required: false, ex: 'Finca Norte' })
  })
})

describe('cropsToCsv', () => {
  const crop: Crop = {
    id: 'c1',
    code: 'PLA-001',
    type: 'platano',
    variety: 'Hartón',
    area_hectares: '2.50',
    planting_date: '2026-01-15',
    planting_cost: '450000',
    maintenance_cost: '0',
    status: 'activo',
    facility: null,
    note: 'Lote, norte',
  }

  it('writes the columns the import reads, so an export can be imported back', () => {
    const csv = cropsToCsv([{ ...crop, facility: 'f-1' }], new Map([['f-1', 'Finca Norte']]))
    expect(csv.split('\n')[0]).toBe(CSV_HEADERS.join(','))
    const { rows } = parseCropsCsv(csv, {
      facilities: [
        { id: 'f-1', name: 'Finca Norte' },
        { id: 'f-2', name: 'Finca Sur' },
      ],
    })
    expect(rows[0].ok).toBe(true)
    expect(rows[0].data).toMatchObject({
      code: 'PLA-001',
      type: 'platano',
      area_hectares: '2.50',
      planting_cost: '450000',
      maintenance_cost: '0',
      status: 'activo',
      facility: 'f-1',
      note: 'Lote, norte',
    })
  })
})

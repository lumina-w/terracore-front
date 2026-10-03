import { describe, expect, it, vi } from 'vitest'
import {
  CROP_CSV_SPECS,
  CSV_HEADERS,
  CSV_TEMPLATE,
  cropsToCsv,
  parseCropsCsv,
} from '@/features/cultivos/cultivosCsv'
import type { Crop } from '@/features/cultivos/types'

describe('parseCropsCsv', () => {
  it('reads the Spanish headers and normalizes type and status written as labels', () => {
    const { rows, errors } = parseCropsCsv(
      'Codigo,Tipo,Variedad,Hectareas,Siembra,Estado,Notas\n' +
        'PLA-001,Plátano,Hartón,2.50,2026-01-15,Cosechado,Lote norte',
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
      status: 'cosechado',
      facility: null,
      note: 'Lote norte',
    })
    // The preview shows the labels, in the order of the module's columns.
    expect(rows[0].cells).toEqual([
      'PLA-001',
      'Plátano',
      'Hartón',
      '2.50',
      '2026-01-15',
      'Cosechado',
      'Lote norte',
    ])
  })

  it('recognizes Hortalizas with or without capitals and sends the hortalizas code', () => {
    const { rows, errors } = parseCropsCsv(
      'Codigo,Tipo,Hectareas,Siembra\nHOR-001,Hortalizas,0.5,2026-02-01\nHOR-002, HORTALIZAS ,1,2026-02-02',
    )
    expect(errors).toEqual([])
    expect(rows.map((r) => r.data?.type)).toEqual(['hortalizas', 'hortalizas'])
    expect(rows[0].cells[1]).toBe('Hortalizas')
  })

  it('lists Hortalizas among the accepted types of the import guide', () => {
    const spec = CROP_CSV_SPECS.find((s) => s.col === 'Tipo')
    expect(spec?.note).toContain('Hortalizas')
  })

  it('still accepts the API field names as headers and defaults the status to activo', () => {
    const { rows, errors } = parseCropsCsv(
      'code,type,area_hectares,planting_date\nPLA-001,platano,2.5,2026-01-15',
    )
    expect(errors).toEqual([])
    expect(rows[0].data).toMatchObject({ code: 'PLA-001', status: 'activo', variety: '' })
  })

  it('keeps a quoted cell with a comma in it', () => {
    const { rows } = parseCropsCsv(
      'Codigo,Tipo,Hectareas,Siembra,Notas\nPLA-001,platano,1,2026-01-15,"Lote, norte"',
    )
    expect(rows[0].data?.note).toBe('Lote, norte')
  })

  it('reports the missing required columns as problems of the whole file', () => {
    const result = parseCropsCsv('Codigo,Tipo\nA,platano')
    expect(result.rows).toEqual([])
    expect(result.errors).toEqual(["Falta columna 'Hectareas'.", "Falta columna 'Siembra'."])
  })

  it('reports an empty file', () => {
    expect(parseCropsCsv('').errors[0]).toMatch(/vacío/)
    expect(parseCropsCsv('Codigo,Tipo,Hectareas,Siembra').errors[0]).toMatch(/vacío/)
  })

  it('flags each bad row with every reason and keeps the good ones importable', () => {
    const { rows } = parseCropsCsv(
      'Codigo,Tipo,Hectareas,Siembra,Estado\n' +
        'PLA-001,platano,2.5,2026-01-15,\n' +
        'X-1,trigo,abc,15/01/2026,raro',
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
        'Codigo,Tipo,Hectareas,Siembra\n' +
          'A-1,maiz,0,2026-01-15\n' +
          'A-2,maiz,1.234,2026-01-15\n' +
          'A-3,maiz,1,2026-06-16\n' +
          'A-4,maiz,1,2026-02-30',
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
      'Codigo,Tipo,Hectareas,Siembra\n' +
        'CUL-001,maiz,1,2026-01-15\n' +
        'NEW-1,maiz,1,2026-01-15\n' +
        'new-1,maiz,1,2026-01-15',
      { existingCodes: ['CUL-001'] },
    )
    expect(rows.map((r) => r.ok)).toEqual([false, true, false])
    expect(rows[0].error).toMatch(/duplicado/)
    expect(rows[2].error).toMatch(/duplicado/)
  })

  it('resolves the optional Sede column by name and flags one that matches nothing', () => {
    const facilities = [{ id: 'f-1', name: 'Finca Norte' }]
    const { rows } = parseCropsCsv(
      'Codigo,Tipo,Hectareas,Siembra,Sede\n' +
        'A-1,maiz,1,2026-01-15,finca norte\n' +
        'A-2,maiz,1,2026-01-15,\n' +
        'A-3,maiz,1,2026-01-15,Otra',
      { facilities },
    )
    expect(rows[0].data?.facility).toBe('f-1')
    expect(rows[1].data?.facility).toBeNull()
    expect(rows[2].ok).toBe(false)
    expect(rows[2].error).toMatch(/Sede/)
  })

  it('enforces the length limits of the API', () => {
    const { rows } = parseCropsCsv(
      `Codigo,Tipo,Variedad,Hectareas,Siembra\n${'C'.repeat(51)},maiz,${'v'.repeat(101)},1,2026-01-15`,
    )
    expect(rows[0].error).toContain('Codigo')
    expect(rows[0].error).toContain('Variedad')
  })

  it('ignores a byte order mark at the start of the file', () => {
    const { rows, errors } = parseCropsCsv(
      '\uFEFFCodigo,Tipo,Hectareas,Siembra\nA-1,maiz,1,2026-01-15',
    )
    expect(errors).toEqual([])
    expect(rows[0].ok).toBe(true)
  })

  it('parses its own template without a single error', () => {
    const { rows, errors } = parseCropsCsv(CSV_TEMPLATE)
    expect(errors).toEqual([])
    expect(rows.every((r) => r.ok)).toBe(true)
  })
})

describe('crop CSV documentation', () => {
  it('has one spec row per column of the file plus the optional Sede', () => {
    expect(CROP_CSV_SPECS.map((s) => s.col)).toEqual([...CSV_HEADERS, 'Sede'])
    expect(CROP_CSV_SPECS.filter((s) => s.required).map((s) => s.col)).toEqual([
      'Codigo',
      'Tipo',
      'Hectareas',
      'Siembra',
    ])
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
    status: 'activo',
    facility: null,
    note: 'Lote, norte',
  }

  it('writes the columns the import reads, so an export can be imported back', () => {
    const csv = cropsToCsv([crop])
    expect(csv.split('\n')[0]).toBe(CSV_HEADERS.join(','))
    const { rows } = parseCropsCsv(csv)
    expect(rows[0].ok).toBe(true)
    expect(rows[0].data).toMatchObject({
      code: 'PLA-001',
      type: 'platano',
      area_hectares: '2.50',
      status: 'activo',
      note: 'Lote, norte',
    })
  })
})

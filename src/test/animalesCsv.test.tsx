import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MONEY_RULE } from '@/components/shared/importCommon'
import { ANIMAL_CSV_COLS, animalImportSpecs } from '@/features/animales/importSpecs'
import {
  ANIMAL_RAZAS_BY_TIPO,
  ANIMAL_SALUDES_VIVO,
  ANIMAL_TIPOS,
  animalesTemplateRows,
  parseAnimalesCsv,
} from '@/features/animales/animalesCsv'

const HEADER = ANIMAL_CSV_COLS.join(',')
const ROW = (price = '2500000', sede = '') =>
  `BOV-001,Lola,Bovino,,Holstein,Hembra,Leche,445,Potrero 1,${sede},Saludable,2024-03-21,,${price},2024-04-01,Nota`
const ctx = {
  existingIds: [] as string[],
  facilities: [{ id: 'f1', name: 'Finca El Rancho' }],
  today: '2026-01-01',
}

describe('parseAnimalesCsv', () => {
  it('reads a "Código" header as the ID column', () => {
    const text = HEADER.replace(/^ID/, 'Código') + '\n' + ROW()
    const { rows, errors } = parseAnimalesCsv(text, ctx)
    expect(errors).toEqual([])
    expect(rows[0].ok).toBe(true)
    expect(rows[0].data?.id).toBe('BOV-001')
  })

  it('keeps reading the older underscore headers', () => {
    const text =
      'ID,Nombre,Tipo,Raza,Sexo,Nacimiento,Peso,Precio_adq,Fecha_adq,Salud,Ubicacion\n' +
      'BOV-001,Lola,Bovino,Holstein,hembra,2024-03-21,445,2500000,2024-04-01,Saludable,Potrero 1'
    const { rows, errors } = parseAnimalesCsv(text, ctx)
    expect(errors).toEqual([])
    expect(rows[0].ok).toBe(true)
  })

  it('applies the shared money rule to Precio adq.', () => {
    const ok = parseAnimalesCsv(`${HEADER}\n${ROW('2500000.50')}`, ctx).rows[0]
    expect(ok.ok).toBe(true)
    expect(ok.data?.purchase_price).toBe(2500000.5)
    expect(parseAnimalesCsv(`${HEADER}\n${ROW('0')}`, ctx).rows[0].data?.purchase_price).toBe(0)
    for (const bad of ['1.500.000', '$2500000', '2500000.123', '-5']) {
      const r = parseAnimalesCsv(`${HEADER}\n${ROW(bad)}`, ctx).rows[0]
      expect(r.ok).toBe(false)
      expect(r.error).toContain(`Columna Precio adq.: "${bad}" no es válido. ${MONEY_RULE}`)
    }
    const empty = parseAnimalesCsv(`${HEADER}\n${ROW('')}`, ctx).rows[0]
    expect(empty.error).toContain('Columna Precio adq.: vacío (requerido)')
  })

  it('resolves Sede by name, refuses an unknown one and leaves a blank one to the page', () => {
    const named = parseAnimalesCsv(`${HEADER}\n${ROW('1', 'finca el rancho')}`, ctx).rows[0]
    expect(named.data?.facility).toBe('f1')
    expect(named.cells[9]).toBe('Finca El Rancho')
    const blank = parseAnimalesCsv(`${HEADER}\n${ROW('1', '')}`, ctx).rows[0]
    expect(blank.ok).toBe(true)
    expect(blank.data?.facility).toBeUndefined()
    const unknown = parseAnimalesCsv(`${HEADER}\n${ROW('1', 'Otra')}`, ctx).rows[0]
    expect(unknown.ok).toBe(false)
    expect(unknown.error).toContain('Columna Sede: "Otra" no es una sede registrada')
    const several = {
      ...ctx,
      facilities: [...ctx.facilities, { id: 'f2', name: 'Finca Dos' }],
    }
    const missing = parseAnimalesCsv(`${HEADER}\n${ROW('1', '')}`, several).rows[0]
    expect(missing.error).toContain('Con más de una sede debes indicar la del animal')
  })

  it('refuses existing and repeated IDs and lists valid rows first', () => {
    const text = `${HEADER}\n${ROW().replace('BOV-001', 'BOV-009')}\n${ROW()}\n${ROW()}`
    const { rows } = parseAnimalesCsv(text, { ...ctx, existingIds: ['BOV-009'] })
    expect(rows.map((r) => [r.line, r.ok])).toEqual([
      [3, true],
      [2, false],
      [4, false],
    ])
    expect(rows[1].error).toContain('duplicado')
  })

  it('reports missing columns of the file', () => {
    const { errors } = parseAnimalesCsv('ID,Nombre\nBOV-001,Lola', ctx)
    expect(errors).toContain("Falta columna 'Precio adq.'.")
    expect(errors).toContain("Falta columna 'Sexo'.")
  })

  it('reads Sexo without case and refuses any other value', () => {
    const ok = parseAnimalesCsv(`${HEADER}\n${ROW()}`, ctx).rows[0]
    expect(ok.data?.sexo).toBe('Hembra')
    const bad = parseAnimalesCsv(`${HEADER}\n${ROW().replace('Hembra', 'Toro')}`, ctx).rows[0]
    expect(bad.ok).toBe(false)
    expect(bad.error).toContain('Columna Sexo: "Toro" no reconocido. Esperado: Macho, Hembra')
    const empty = parseAnimalesCsv(`${HEADER}\n${ROW().replace('Hembra', '')}`, ctx).rows[0]
    expect(empty.error).toContain('Columna Sexo: vacío, requerido')
  })
})

describe('Animales import columns', () => {
  it('uses one order for the template, the spec table and the preview, ID first', () => {
    expect([...ANIMAL_CSV_COLS]).toEqual([
      'ID',
      'Nombre',
      'Tipo',
      'Especie',
      'Raza',
      'Sexo',
      'Finalidad',
      'Peso',
      'Ubicación',
      'Sede',
      'Salud',
      'Nacimiento',
      'Madre',
      'Precio adq.',
      'Fecha adq.',
      'Notas',
    ])
    const specs = animalImportSpecs(ANIMAL_TIPOS, ANIMAL_SALUDES_VIVO, ANIMAL_RAZAS_BY_TIPO, [])
    expect(specs.map((s) => s.col)).toEqual([...ANIMAL_CSV_COLS])
    expect(specs.map((s) => s.col)).not.toContain('Código')
    animalesTemplateRows('Finca').forEach((r) => expect(r).toHaveLength(ANIMAL_CSV_COLS.length))
    const preview = parseAnimalesCsv(`${ANIMAL_CSV_COLS.join(',')}\n${ROW()}`, ctx).rows[0]
    expect(preview.cells).toHaveLength(ANIMAL_CSV_COLS.length)
  })

  it('imports its own template', () => {
    const text = [
      ANIMAL_CSV_COLS.join(','),
      ...animalesTemplateRows('Finca El Rancho').map((r) => r.join(',')),
    ].join('\n')
    const { rows } = parseAnimalesCsv(text, ctx)
    expect(rows.every((r) => r.ok)).toBe(true)
  })

  it('shows the shared money rule for Precio adq.', () => {
    const specs = animalImportSpecs(ANIMAL_TIPOS, ANIMAL_SALUDES_VIVO, ANIMAL_RAZAS_BY_TIPO, [])
    render(<>{specs.find((s) => s.col === 'Precio adq.')!.note}</>)
    expect(screen.getByText(MONEY_RULE)).toBeInTheDocument()
  })
})

describe('Especie, Finalidad and Madre', () => {
  const line = (especie: string, finalidad: string, madre: string) =>
    `AVI-001,Pinta,Avícola,${especie},Leghorn,Hembra,${finalidad},2,Gallinero 2,,Saludable,2025-06-01,${madre},0,2025-06-01,`

  it('reads the purposes by label and the mother by its ID', () => {
    const row = parseAnimalesCsv(
      `${HEADER}\n${line('Gallina', '"Huevos para consumo, Reproducción"', 'AVI-000')}`,
      { ...ctx, mothers: [{ id: 'a-0', code: 'AVI-000' }] },
    ).rows[0]
    expect(row.ok).toBe(true)
    expect(row.data).toMatchObject({
      especie: 'Gallina',
      finalidades: ['huevos_consumo', 'reproduccion'],
      madre: 'a-0',
    })
  })

  it('refuses an unknown purpose and a mother that is not in the herd', () => {
    const row = parseAnimalesCsv(`${HEADER}\n${line('Gallina', 'Volar', 'AVI-404')}`, ctx).rows[0]
    expect(row.ok).toBe(false)
    expect(row.error).toContain('Columna Finalidad: "Volar" no reconocida')
    expect(row.error).toContain('Columna Madre: "AVI-404" no está registrada')
  })
})

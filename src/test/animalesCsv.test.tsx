import { describe, it, expect } from 'vitest'
import { csvEscape } from '@/lib/csv'
import { ANIMAL_CSV_COLS, animalImportSpecs } from '@/features/animales/importSpecs'
import {
  ANIMAL_RAZAS_BY_TIPO,
  ANIMAL_SALUDES_VIVO,
  ANIMAL_TIPOS,
  ANIMAL_PRICE_ZERO_HINT,
  animalesTemplateRows,
  parseAnimalesCsv,
} from '@/features/animales/animalesCsv'

const HEADER = ANIMAL_CSV_COLS.join(',')
const ROW = (price = '2500000', sede = '') =>
  `BOV-001,Lola,Saludable,Bovino,,Holstein,Hembra,Leche,445,2024-03-21,Potrero 1,${sede},,${price},2024-04-01,Nota,,,,,`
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
      'ID,Nombre,Tipo,Raza,Sexo,Finalidad,Nacimiento,Peso,Precio_adq,Fecha_adq,Salud,Ubicacion\n' +
      'BOV-001,Lola,Bovino,Holstein,hembra,Leche,2024-03-21,445,2500000,2024-04-01,Saludable,Potrero 1'
    const { rows, errors } = parseAnimalesCsv(text, ctx)
    expect(errors).toEqual([])
    expect(rows[0].ok).toBe(true)
  })

  it('applies the shared money rule to Precio adq.', () => {
    const ok = parseAnimalesCsv(`${HEADER}\n${ROW('"2500000,50"')}`, ctx).rows[0]
    expect(ok.ok).toBe(true)
    expect(ok.data?.purchase_price).toBe(2500000.5)
    expect(parseAnimalesCsv(`${HEADER}\n${ROW('0')}`, ctx).rows[0].data?.purchase_price).toBe(0)
    const grouped = parseAnimalesCsv(`${HEADER}\n${ROW('1.500.000')}`, ctx).rows[0]
    expect(grouped.ok).toBe(true)
    expect(grouped.data?.purchase_price).toBe(1500000)
    for (const bad of ['1.500', '$2500000', '-5']) {
      const r = parseAnimalesCsv(`${HEADER}\n${ROW(bad)}`, ctx).rows[0]
      expect(r.ok).toBe(false)
      expect(r.error).toContain(`Columna Precio_adq: "${bad}" no es un número válido`)
    }
    const empty = parseAnimalesCsv(`${HEADER}\n${ROW('')}`, ctx).rows[0]
    expect(empty.error).toContain('Columna Precio_adq: vacío, requerido.')
  })

  it('resolves Sede by name, refuses an unknown one and leaves a blank one to the page', () => {
    const named = parseAnimalesCsv(`${HEADER}\n${ROW('1', 'finca el rancho')}`, ctx).rows[0]
    expect(named.data?.facility).toBe('f1')
    expect(named.cells[11]).toBe('Finca El Rancho')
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
    expect(errors).toContain("Falta columna 'Precio de adquisición'.")
    expect(errors).toContain("Falta columna 'Sexo'.")
    expect(errors).toContain("Falta columna 'Finalidad productiva'.")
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

describe('Peso and Nacimiento cells', () => {
  const row = (peso: string, nacimiento = '2024-03-21') =>
    HEADER +
    '\n' +
    `BOV-001,Lola,Saludable,Bovino,,Holstein,Hembra,Leche,"${peso}",${nacimiento},Potrero 1,,,2500000,2024-04-01,,,,,,`

  it('reads a decimal comma as a decimal, not as a digit to strip', () => {
    const { rows } = parseAnimalesCsv(row('445,5'), ctx)
    expect(rows[0].ok).toBe(true)
    expect(rows[0].data?.peso).toBe(445.5)
  })

  it('reads a decimal point the same as a decimal comma', () => {
    const parsed = parseAnimalesCsv(row('445.5'), ctx).rows[0]
    expect(parsed.ok).toBe(true)
    expect(parsed.data?.peso).toBe(445.5)
  })

  it('refuses a weight that is not a number instead of importing 0', () => {
    const { rows } = parseAnimalesCsv(row('abc'), ctx)
    expect(rows[0].ok).toBe(false)
    expect(rows[0].error).toContain('Columna Peso')
  })

  it('refuses a birth date that is not YYYY-MM-DD or is in the future', () => {
    const bad = parseAnimalesCsv(row('445', '21/03/2024'), ctx).rows[0]
    expect(bad.ok).toBe(false)
    expect(bad.error).toContain('Columna Nacimiento: "21/03/2024" debe ser YYYY-MM-DD')
    const future = parseAnimalesCsv(row('445', '2026-06-01'), ctx).rows[0]
    expect(future.ok).toBe(false)
    expect(future.error).toContain('Columna Nacimiento: no puede ser una fecha futura')
  })
})

describe('Animales import columns', () => {
  it('uses one order for the template, the spec table and the preview, ID first', () => {
    expect([...ANIMAL_CSV_COLS]).toEqual([
      'Identificador único',
      'Nombre del animal',
      'Estado de salud',
      'Tipo de animal',
      'Especie',
      'Raza',
      'Sexo',
      'Finalidad productiva',
      'Peso',
      'Fecha de nacimiento',
      'Ubicación',
      'Sede',
      'Madre',
      'Precio de adquisición',
      'Fecha de adquisición',
      'Notas del animal',
      'Motivo de baja',
      'Fecha de baja',
      'Valor de venta',
      'Nota de baja',
      'Estado de salud antes de la baja',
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
      ...animalesTemplateRows('Finca El Rancho').map((r) => r.map(csvEscape).join(',')),
    ].join('\n')
    const { rows } = parseAnimalesCsv(text, ctx)
    expect(rows.every((r) => r.ok)).toBe(true)
  })

  it('shows the shared money rule for Precio adq.', () => {
    const specs = animalImportSpecs(ANIMAL_TIPOS, ANIMAL_SALUDES_VIVO, ANIMAL_RAZAS_BY_TIPO, [])
    const price = specs.find((s) => s.col === 'Precio de adquisición')!
    expect(price.rule?.format).toBe('0,00')
    expect(price.rule?.rules).toContain(ANIMAL_PRICE_ZERO_HINT)
  })
})

describe('Especie, Finalidad and Madre', () => {
  const line = (especie: string, finalidad: string, madre: string) =>
    `AVI-001,Pinta,Saludable,Avícola,${especie},Leghorn,Hembra,${finalidad},2,2025-06-01,Gallinero 2,,${madre},0,2025-06-01,,,,,,`

  it('reads the purposes by label and the mother by her name, never by a code', () => {
    const row = parseAnimalesCsv(
      `${HEADER}\n${line('Gallina', '"Huevos para consumo, Reproducción"', 'Clueca')}`,
      { ...ctx, mothers: [{ id: 'a-0', code: 'AVI-000', nombre: 'Clueca' }] },
    ).rows[0]
    expect(row.ok).toBe(true)
    expect(row.data).toMatchObject({
      especie: 'Gallina',
      finalidades: ['huevos_consumo', 'reproduccion'],
      madre: 'a-0',
    })
  })

  it('refuses an unknown purpose and a mother that is not in the herd', () => {
    const row = parseAnimalesCsv(`${HEADER}\n${line('Gallina', 'Volar', 'Nadie')}`, ctx).rows[0]
    expect(row.ok).toBe(false)
    expect(row.error).toContain('Columna Finalidad productiva: "Volar" no reconocida')
    expect(row.error).toContain('Columna Madre: "Nadie" no está registrada')
  })
})

describe('Animales rules the form and the backend apply', () => {
  const line = (
    tipo: string,
    especie: string,
    raza: string,
    finalidad: string,
    madre = '',
    peso = '2',
  ) =>
    `${tipo === 'Avícola' ? 'AVI' : 'BOV'}-001,Pinta,Saludable,${tipo},${especie},${raza},Hembra,${finalidad},${peso},2025-06-01,Potrero 1,,${madre},0,2025-06-01,,,,,,`
  const parse = (
    l: string,
    mothers: {
      id: string
      code: string
      nombre?: string
      sexo?: string
      nacimiento?: string
      tipo?: string
    }[] = [],
  ) => parseAnimalesCsv(`${HEADER}\n${l}`, { ...ctx, mothers }).rows[0]

  it('asks birds for a known species and drops it in the other types', () => {
    expect(parse(line('Avícola', '', 'Leghorn', 'Huevos para consumo')).error).toContain(
      'Columna Especie: vacía',
    )
    expect(parse(line('Avícola', 'Avestruz', 'Leghorn', 'Huevos para consumo')).error).toContain(
      'no reconocida',
    )
    expect(parse(line('Avícola', 'gallina', 'Leghorn', 'Huevos para consumo')).ok).toBe(true)
    const bovine = parse(line('Bovino', 'Bos taurus', 'Holstein', 'Leche'))
    expect(bovine.ok).toBe(true)
    expect(bovine.data?.especie).toBe('')
  })

  it('requires at least one finalidad and takes only the purposes of the type', () => {
    expect(parse(line('Bovino', '', 'Holstein', '')).error).toContain(
      'Columna Finalidad productiva: vacío, requerido',
    )
    expect(parse(line('Bovino', '', 'Holstein', 'Huevos para consumo')).error).toContain(
      'no aplica a Bovino',
    )
    expect(parse(line('Bovino', '', 'Holstein', 'Leche')).ok).toBe(true)
  })

  it('refuses a mother that is not a female or was born after the calf', () => {
    expect(
      parse(line('Bovino', '', 'Holstein', 'Leche', 'Toro'), [
        { id: 'm', code: 'BOV-000', nombre: 'Toro', sexo: 'Macho' },
      ]).error,
    ).toContain('no es hembra')
    expect(
      parse(line('Bovino', '', 'Holstein', 'Leche', 'Rosa'), [
        { id: 'm', code: 'BOV-000', nombre: 'Rosa', sexo: 'Hembra', nacimiento: '2025-07-01' },
      ]).error,
    ).toContain('no puede haber nacido después de su cría')
  })

  it('takes a mother from an earlier row of the file, not a later one', () => {
    const mom = line('Bovino', '', 'Holstein', 'Leche').replace('BOV-001,Pinta', 'BOV-005,Rosa')
    const calf = line('Bovino', '', 'Holstein', 'Leche', 'Rosa').replace('2025-06-01', '2025-08-01')
    const rows = parseAnimalesCsv(
      `${HEADER}\n${mom}\n${calf.replace(',2025-06-01,', ',2025-08-01,')}`,
      ctx,
    ).rows
    expect(rows[1].error).toBe('')
    expect(rows[1].data).toMatchObject({ madre: null, madreCode: 'BOV-005' })
    const later = parseAnimalesCsv(`${HEADER}\n${calf}\n${mom}`, ctx).rows
    expect(later.find((r) => r.cells[0] === 'BOV-001')?.error).toContain('ni en una fila anterior')
  })

  it('refuses a name two animals share: the link would be a guess', () => {
    const error = parse(line('Bovino', '', 'Holstein', 'Leche', 'Rosa'), [
      { id: 'a', code: 'BOV-010', nombre: 'Rosa' },
      { id: 'b', code: 'BOV-011', nombre: 'rosa' },
    ]).error
    expect(error).toContain('hay 2 animales llamados "Rosa" (BOV-010, BOV-011)')
  })

  it('takes a mother of the same type only', () => {
    expect(
      parse(line('Bovino', '', 'Holstein', 'Leche', 'Oveja'), [
        { id: 'm', code: 'OVI-000', nombre: 'Oveja', sexo: 'Hembra', tipo: 'ovino' },
      ]).error,
    ).toContain('"Oveja" es Ovino, no Bovino como la cría')
  })

  it('caps the weight at what the backend stores', () => {
    expect(parse(line('Bovino', '', 'Holstein', 'Leche', '', '100000')).error).toContain('99999,99')
    expect(parse(line('Bovino', '', 'Holstein', 'Leche', '', '"445,5"')).ok).toBe(true)
  })

  it('exposes all 21 columns in canonical order across specs, template and parser', () => {
    expect(ANIMAL_CSV_COLS).toHaveLength(21)
    const specs = animalImportSpecs(ANIMAL_TIPOS, ANIMAL_SALUDES_VIVO, ANIMAL_RAZAS_BY_TIPO, [
      'Finca El Rancho',
    ])
    expect(specs.map((s) => s.col)).toEqual([...ANIMAL_CSV_COLS])
    expect(specs.find((s) => s.col === 'Sede')?.required).toBe(true)

    const templateRows = animalesTemplateRows('Finca El Rancho')
    for (const r of templateRows) expect(r).toHaveLength(21)

    const csv = [ANIMAL_CSV_COLS, ...templateRows].map((r) => r.map(csvEscape).join(',')).join('\n')
    const parsed = parseAnimalesCsv(csv, ctx)
    expect(parsed.errors).toEqual([])
    expect(parsed.rows.every((r) => r.ok)).toBe(true)
  })
})

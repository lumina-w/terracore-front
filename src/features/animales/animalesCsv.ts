import { AVIAN_SPECIES, PURPOSE_LABEL, PURPOSES_BY_TYPE } from '@/features/produccion/catalog'
import {
  checkFacilityCell,
  checkIdCell,
  checkLocationCell,
  checkNotesCell,
  commaDecimal,
  headerIndex,
  type ImportFacility as SharedImportFacility,
} from '@/components/shared/importCommon'
import { parseDecimalInput } from '@/features/produccion/numbers'
import { parseCsvText, type CsvParseResult, type CsvPreviewRow } from '@/lib/csv'
import { todayInBogota } from '@/lib/dates'
import {
  ANIMAL_SEXOS,
  EXIT_REASON_LABEL,
  type Animal,
  type ExitReason,
} from '@/features/animales/types'

export const ANIMAL_TIPOS: Animal['tipo'][] = [
  'Bovino',
  'Porcino',
  'Ovino',
  'Caprino',
  'Equino',
  'Avícola',
  'Otro',
]

export const ANIMAL_RAZAS_BY_TIPO: Record<string, string[]> = {
  Bovino: ['Holstein', 'Normando', 'Gyr', 'Brahman', 'Nelore', 'Cebú', 'Shorthorn'],
  Porcino: ['Landrace', 'Duroc', 'Pietrain', 'Yorkshire', 'Hampshire', 'Criollo Colombiano'],
  Ovino: [
    'Katahdin',
    'Santa Inés',
    'Dorper',
    'Pelibuey',
    'Charollais',
    'Corriedale',
    'Romney Marsh',
    'Merino Rambouillet',
    'Criolla',
  ],
  Caprino: ['Saanen', 'Alpina', 'Toggenburg', 'Anglonubiana', 'Boer', 'Angora'],
  Equino: [
    'Paso Fino Colombiano',
    'Trocha Pura',
    'Trocha-Galope',
    'Trote-Galope',
    'Criollo Llanero Araucano',
    'Pura Sangre',
  ],
  Avícola: [
    'Leghorn',
    'Babcock Brown',
    'Lohmann Brown',
    'Dekalb Warren',
    'Hisex Brown',
    'Rhode Island Red',
    'Sussex',
    'Plymouth Rock',
    'Ross',
    'Hubbard',
    'Cornish',
  ],
  Otro: [],
}

const TIPO_PREFIX: Record<string, string> = {
  Bovino: 'BOV',
  Porcino: 'POR',
  Ovino: 'OVI',
  Caprino: 'CAP',
  Equino: 'EQU',
  Avícola: 'AVI',
  Otro: 'OTR',
}

const ID_PREFIXES = Object.values(TIPO_PREFIX)

/** A name as the Madre column compares it: no case, accents or extra spaces. */
const nameKey = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

/** "Avícola" -> "avicola", the key of `PURPOSES_BY_TYPE`. */
const tipoKey = (tipo: string) =>
  tipo
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** A death is registered with Dar de baja > Muerte, so the import never takes Fallecido. */
export const ANIMAL_SALUDES_VIVO: Animal['salud'][] = [
  'Saludable',
  'En tratamiento',
  'Enfermo',
  'Cuarentena',
]

/** What a 0 means in Precio adq.: the spec table and the parser say the same. */
export const ANIMAL_PRICE_ZERO_HINT = 'Escribe 0 si nació en la finca o no tuvo costo'

/** The backend animal note takes up to 2000 characters. */
export const ANIMAL_NOTES_MAX = 2000
const NOTES_MAX = ANIMAL_NOTES_MAX

export type ImportFacility = SharedImportFacility

export interface ParseAnimalesContext {
  /** IDs already in the system: a row repeating one cannot be imported. */
  existingIds: string[]
  /** Facilities of the tenant, to resolve the optional Sede column by name. */
  facilities: ImportFacility[]
  /** Defaults to today in Bogotá; tests pin it. */
  today?: string
  /** The herd, to resolve the Madre column (a name) to an id and check it can be one. */
  mothers?: {
    id: string
    code: string
    nombre?: string
    sexo?: string
    nacimiento?: string
    tipo?: string
  }[]
}

/**
 * Checks an uploaded Animales file row by row. `data` of an ok row is the animal to
 * send; its facility stays undefined when the Sede cell is blank (the page stamps
 * the active one). Cells follow `ANIMAL_CSV_COLS`.
 */
export function parseAnimalesCsv(
  text: string,
  { existingIds, facilities, today = todayInBogota(), mothers = [] }: ParseAnimalesContext,
): CsvParseResult<Animal> {
  const table = parseCsvText(text.replace(/^\uFEFF/, ''))
  if (table.length < 2) return { rows: [], errors: ['El archivo está vacío o sin datos.'] }

  const hdr = table[0]
  const cId = headerIndex(hdr, 'Identificador único', 'ID')
  const cNom = headerIndex(hdr, 'Nombre del animal', 'Nombre')
  const cTip = headerIndex(hdr, 'Tipo de animal', 'Tipo')
  const cRaz = headerIndex(hdr, 'Raza')
  const cSex = headerIndex(hdr, 'Sexo')
  const cEsp = headerIndex(hdr, 'Especie')
  const cFin = headerIndex(hdr, 'Finalidad productiva', 'Finalidad')
  const cMad = headerIndex(hdr, 'Madre')
  const cNac = headerIndex(hdr, 'Fecha de nacimiento', 'Nacimiento')
  const cPes = headerIndex(hdr, 'Peso')
  const cPriceAdq = headerIndex(hdr, 'Precio de adquisición', 'Precio adq.')
  const cAdq = headerIndex(hdr, 'Fecha de adquisición', 'Fecha adq.')
  const cSal = headerIndex(hdr, 'Estado de salud', 'Salud')
  const cUbi = headerIndex(hdr, 'Ubicación')
  const cSede = headerIndex(hdr, 'Sede')
  const cExitReason = headerIndex(hdr, 'Motivo de baja', 'Motivo baja')
  const cExitedAt = headerIndex(hdr, 'Fecha de baja', 'Fecha baja')
  const cSaleValue = headerIndex(hdr, 'Valor de venta', 'Valor venta')
  const cExitNote = headerIndex(hdr, 'Nota de baja', 'Nota baja')
  const cHealthBefore = headerIndex(hdr, 'Estado de salud antes de la baja', 'Salud previa')
  const cNotas = headerIndex(hdr, 'Notas del animal', 'Notas')

  const errors: string[] = []
  if (cId < 0) errors.push("Falta columna 'Identificador único'.")
  if (cNom < 0) errors.push("Falta columna 'Nombre del animal'.")
  if (cTip < 0) errors.push("Falta columna 'Tipo de animal'.")
  if (cRaz < 0) errors.push("Falta columna 'Raza'.")
  if (cSex < 0) errors.push("Falta columna 'Sexo'.")
  if (cFin < 0) errors.push("Falta columna 'Finalidad productiva'.")
  if (cNac < 0) errors.push("Falta columna 'Fecha de nacimiento'.")
  if (cPes < 0) errors.push("Falta columna 'Peso'.")
  if (cPriceAdq < 0) errors.push("Falta columna 'Precio de adquisición'.")
  if (cAdq < 0) errors.push("Falta columna 'Fecha de adquisición'.")
  if (cSal < 0) errors.push("Falta columna 'Estado de salud'.")
  if (cUbi < 0) errors.push("Falta columna 'Ubicación'.")

  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
  const normalize = (s: string) => s.replace(/_/g, ' ').trim()
  const seen = new Set(existingIds)
  // The rows accepted so far, by name: a calf further down can name one as its mother.
  const fileMothers: {
    code: string
    nombre: string
    sexo?: string
    nacimiento?: string
    tipo?: string
  }[] = []
  const valid: CsvPreviewRow<Animal>[] = []
  const invalid: CsvPreviewRow<Animal>[] = []

  table.slice(1).forEach((r, i) => {
    const id = cell(r, cId)
    const nombre = cell(r, cNom)
    const tipo = normalize(cell(r, cTip))
    const salud = normalize(cell(r, cSal)) as Animal['salud']
    const ubicacion = normalize(cell(r, cUbi))
    const priceRaw = cell(r, cPriceAdq)
    const priceValue = parseDecimalInput(priceRaw)
    const price =
      priceValue === null
        ? {
            error: priceRaw.trim()
              ? `Columna Precio_adq: "${priceRaw}" no es un número válido`
              : `Columna Precio_adq: vacío, requerido. ${ANIMAL_PRICE_ZERO_HINT}`,
          }
        : { value: priceValue }
    const acquired_at = cell(r, cAdq)
    const rawRaza = cell(r, cRaz)
    const breedList = ANIMAL_RAZAS_BY_TIPO[tipo] ?? []
    const raza = breedList.find((b) => b.toLowerCase() === rawRaza.toLowerCase()) ?? rawRaza
    const extraErrors: string[] = []
    const rawEspecie = cell(r, cEsp)
    // Only birds have a species: in the other types the type already says it, so a
    // value there (an older export) is dropped, not refused.
    const especie =
      tipo === 'Avícola'
        ? (AVIAN_SPECIES.find((x) => x.toLowerCase() === rawEspecie.toLowerCase()) ?? rawEspecie)
        : ''
    const rawFin = cell(r, cFin)
    const finLabels = rawFin
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)
    const finalidades: string[] = []
    if (finLabels.length === 0) extraErrors.push('Columna Finalidad productiva: vacío, requerido')
    for (const label of finLabels) {
      const key = (Object.keys(PURPOSE_LABEL) as (keyof typeof PURPOSE_LABEL)[]).find(
        (k) => k === label.toLowerCase() || PURPOSE_LABEL[k].toLowerCase() === label.toLowerCase(),
      )
      const allowed = PURPOSES_BY_TYPE[tipoKey(tipo)] ?? []
      if (key && allowed.length > 0 && !allowed.includes(key))
        extraErrors.push(
          `Columna Finalidad productiva: "${label}" no aplica a ${tipo}. Esperado: ${allowed.map((k) => PURPOSE_LABEL[k]).join(', ')}`,
        )
      else if (key) finalidades.push(key)
      else
        extraErrors.push(
          `Columna Finalidad productiva: "${label}" no reconocida. Esperado: ${Object.values(PURPOSE_LABEL).join(', ')}`,
        )
    }
    // Modules link by name, never by code: the Madre column names the mother, a
    // registered animal or a row accepted earlier in this file.
    const madreName = cell(r, cMad)
    const named = madreName
      ? [
          ...mothers.filter((m) => nameKey(m.nombre ?? '') === nameKey(madreName)),
          ...fileMothers.filter((m) => nameKey(m.nombre) === nameKey(madreName)),
        ]
      : []
    const mother = named.length === 1 ? named[0] : undefined
    const registered = mother && 'id' in mother ? mother : undefined
    const inFile = mother && !('id' in mother) ? mother : undefined
    const madre = registered?.id ?? null
    if (madreName && named.length > 1)
      extraErrors.push(
        `Columna Madre: hay ${named.length} animales llamados "${madreName}" (${named.map((m) => m.code).join(', ')}). Cambia el nombre de uno para poder enlazarla`,
      )
    else if (madreName && !mother)
      extraErrors.push(
        `Columna Madre: "${madreName}" no está registrada en Animales ni en una fila anterior del archivo`,
      )
    else if (mother?.tipo && tipoKey(mother.tipo) !== tipoKey(tipo))
      extraErrors.push(
        `Columna Madre: "${madreName}" es ${ANIMAL_TIPOS.find((t) => tipoKey(t) === tipoKey(mother.tipo!)) ?? mother.tipo}, no ${tipo} como la cría`,
      )
    else if (mother?.sexo && mother.sexo !== 'Hembra')
      extraErrors.push(`Columna Madre: "${madreName}" no es hembra`)
    else if (mother?.nacimiento && /^\d{4}-\d{2}-\d{2}$/.test(cell(r, cNac)))
      if (mother.nacimiento.slice(0, 10) >= cell(r, cNac))
        extraErrors.push(`Columna Madre: "${madreName}" no puede haber nacido después de su cría`)
    if (tipo === 'Avícola' && !especie)
      extraErrors.push(`Columna Especie: vacía. En Avícola es una de: ${AVIAN_SPECIES.join(', ')}`)
    else if (
      tipo === 'Avícola' &&
      !AVIAN_SPECIES.some((x) => x.toLowerCase() === especie.toLowerCase())
    )
      extraErrors.push(
        `Columna Especie: "${especie}" no reconocida. Esperado: ${AVIAN_SPECIES.join(', ')}`,
      )
    const rawSexo = cell(r, cSex)
    const sexo = ANIMAL_SEXOS.find((x) => x.toLowerCase() === rawSexo.toLowerCase())
    const nacimiento = cell(r, cNac)
    const rawPeso = cell(r, cPes)
    const sedeRaw = cell(r, cSede)
    const rawExitReason = cell(r, cExitReason)
    const rawExitedAt = cell(r, cExitedAt)
    const rawSaleValue = cell(r, cSaleValue)
    const rawExitNote = cell(r, cExitNote)
    const rawHealthBefore = normalize(cell(r, cHealthBefore))
    const note = cell(r, cNotas)
    const sede = checkFacilityCell(sedeRaw, facilities, 'la del animal')

    const exitReason = rawExitReason
      ? (Object.keys(EXIT_REASON_LABEL) as ExitReason[]).find(
          (k) =>
            k === rawExitReason.toLowerCase() ||
            EXIT_REASON_LABEL[k].toLowerCase() === rawExitReason.toLowerCase(),
        )
      : undefined
    const saleValueParsed = rawSaleValue !== '' ? parseDecimalInput(rawSaleValue) : null
    const healthBefore = rawHealthBefore
      ? ANIMAL_SALUDES_VIVO.find((s) => s.toLowerCase() === rawHealthBefore.toLowerCase())
      : undefined
    // A comma is the decimal separator ("445,5"), as everywhere in the import.
    const parsedPeso = rawPeso !== '' ? parseDecimalInput(rawPeso) : null
    const peso = parsedPeso ?? 0

    const rowErrors: string[] = [...extraErrors]
    if (!nombre) rowErrors.push('Columna Nombre del animal: vacío, requerido')
    else if (nombre.length > 255) rowErrors.push('Columna Nombre del animal: máximo 255 caracteres')
    if (raza.length > 100) rowErrors.push('Columna Raza: máximo 100 caracteres')
    if (!tipo) rowErrors.push('Columna Tipo de animal: vacío, requerido')
    if (tipo && !(ANIMAL_TIPOS as string[]).includes(tipo))
      rowErrors.push(
        `Columna Tipo de animal: "${tipo}" no reconocido: esperado: ${ANIMAL_TIPOS.join(', ')}`,
      )
    if (!raza) rowErrors.push('Columna Raza: vacío, requerido')
    else if (breedList.length > 0 && !breedList.includes(raza))
      // Only "Otro" takes a free breed: every other type picks from its list.
      rowErrors.push(
        `Columna Raza: "${raza}" no es una raza de ${tipo}. Esperado: ${breedList.join(', ')}`,
      )
    if (!rawSexo) rowErrors.push('Columna Sexo: vacío, requerido')
    else if (!sexo)
      rowErrors.push(
        `Columna Sexo: "${rawSexo}" no reconocido. Esperado: ${ANIMAL_SEXOS.join(', ')}`,
      )
    if (!nacimiento) rowErrors.push('Columna Nacimiento: vacío, requerido')
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(nacimiento))
      rowErrors.push(`Columna Nacimiento: "${nacimiento}" debe ser YYYY-MM-DD`)
    else if (nacimiento > today) rowErrors.push('Columna Nacimiento: no puede ser una fecha futura')
    if (!rawPeso) rowErrors.push('Columna Peso: vacío, requerido')
    else if (parsedPeso === null)
      rowErrors.push(`Columna Peso: "${rawPeso}" debe ser un número con máximo 2 decimales`)
    else if (parsedPeso > 99999.99)
      rowErrors.push(`Columna Peso: "${rawPeso}" debe estar entre 0 y 99999,99`)
    if ('error' in price && price.error) rowErrors.push(price.error)
    if (!acquired_at) rowErrors.push('Columna Fecha adq.: vacío, requerido')
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(acquired_at))
      rowErrors.push(`Columna Fecha adq.: "${acquired_at}" debe ser YYYY-MM-DD`)
    else if (acquired_at > today)
      rowErrors.push('Columna Fecha adq.: no puede ser una fecha futura')
    else if (/^\d{4}-\d{2}-\d{2}$/.test(nacimiento) && acquired_at < nacimiento)
      rowErrors.push('Columna Fecha adq.: no puede ser anterior al nacimiento')
    if (!salud) rowErrors.push('Columna Estado de salud: vacío, requerido')
    else if (salud === 'Fallecido')
      rowErrors.push(
        'Columna Estado de salud: "Fallecido" no se importa. Registra la muerte con Dar de baja → Muerte',
      )
    else if (!ANIMAL_SALUDES_VIVO.includes(salud))
      rowErrors.push(
        `Columna Estado de salud: "${salud}" no reconocido. Esperado: ${ANIMAL_SALUDES_VIVO.join(', ')} (o con guiones: En_tratamiento)`,
      )
    if (rawExitReason && !exitReason) {
      rowErrors.push(
        `Columna Motivo baja: "${rawExitReason}" no reconocido. Esperado: ${Object.values(EXIT_REASON_LABEL).join(', ')}`,
      )
    }
    if (exitReason) {
      if (!rawExitedAt) rowErrors.push('Columna Fecha baja: vacío, requerido con Motivo baja')
      else if (!/^\d{4}-\d{2}-\d{2}$/.test(rawExitedAt))
        rowErrors.push(`Columna Fecha baja: "${rawExitedAt}" debe ser YYYY-MM-DD`)
      else if (rawExitedAt > today)
        rowErrors.push('Columna Fecha baja: no puede ser una fecha futura')
      else if (/^\d{4}-\d{2}-\d{2}$/.test(acquired_at) && rawExitedAt < acquired_at)
        rowErrors.push('Columna Fecha baja: no puede ser anterior a Fecha adq.')

      if (!rawSaleValue) rowErrors.push('Columna Valor venta: vacío, requerido con Motivo baja')
      else if (saleValueParsed === null)
        rowErrors.push(`Columna Valor venta: "${rawSaleValue}" no es un número válido`)
      else if (exitReason !== 'venta' && saleValueParsed !== 0)
        rowErrors.push('Columna Valor venta: debe ser 0 cuando el motivo no es Venta')

      if (!rawExitNote) rowErrors.push('Columna Nota baja: vacío, requerido con Motivo baja')
      else if (rawExitNote.length > NOTES_MAX)
        rowErrors.push(`Columna Nota baja: máximo ${NOTES_MAX} caracteres`)

      if (rawHealthBefore && !healthBefore) {
        rowErrors.push(
          `Columna Estado de salud antes de la baja: "${rawHealthBefore}" no reconocido. Esperado: ${ANIMAL_SALUDES_VIVO.join(', ')}`,
        )
      }
    } else if (rawExitedAt || rawSaleValue || rawExitNote || rawHealthBefore) {
      rowErrors.push('Columna Motivo baja: requerida si indicas datos de baja')
    }
    for (const error of [
      checkIdCell(id, {
        prefixes: ID_PREFIXES,
        expected: TIPO_PREFIX[tipo],
        expectedFrom: ['tipo', tipo],
        seen,
      }),
      checkLocationCell(ubicacion),
      sede.error,
      checkNotesCell(note, NOTES_MAX),
    ])
      if (error) rowErrors.push(error)

    const ok = rowErrors.length === 0
    if (ok) {
      seen.add(id)
      fileMothers.push({ code: id, nombre, sexo: sexo ?? rawSexo, nacimiento, tipo })
    }
    const facility = sede.id
    const row: CsvPreviewRow<Animal> = {
      line: i + 2,
      ok,
      error: rowErrors.join('; '),
      cells: [
        id,
        nombre,
        salud,
        tipo,
        especie,
        raza,
        sexo ?? rawSexo,
        rawFin,
        commaDecimal(peso),
        nacimiento,
        ubicacion,
        sede.label || sedeRaw,
        madreName,
        'value' in price ? String(price.value) : priceRaw || '-',
        acquired_at || '-',
        note,
        exitReason ? EXIT_REASON_LABEL[exitReason] : rawExitReason,
        rawExitedAt,
        saleValueParsed !== null ? commaDecimal(saleValueParsed) : rawSaleValue,
        rawExitNote,
        healthBefore || rawHealthBefore,
      ],
      data: ok
        ? {
            _uuid: '',
            id,
            nombre,
            tipo: tipo as Animal['tipo'],
            raza,
            sexo: sexo ?? '',
            especie,
            finalidades,
            madre,
            ...(inFile ? { madreCode: inFile.code } : {}),
            nacimiento,
            peso,
            salud,
            ubicacion,
            // Undefined when the file has no Sede column or the cell is blank: the
            // page fills it with the active facility, same as a manual create.
            facility,
            purchase_price: 'value' in price ? price.value : null,
            acquired_at,
            ...(exitReason
              ? {
                  exit_reason: exitReason,
                  exited_at: rawExitedAt,
                  sale_value: saleValueParsed ?? 0,
                  exit_note: rawExitNote,
                  health_before_exit: healthBefore ?? '',
                }
              : {}),
            note: note || null,
          }
        : undefined,
    }
    ;(ok ? valid : invalid).push(row)
  })

  return { rows: [...valid, ...invalid], errors }
}

/** The template rows: one per type the example covers, columns in `ANIMAL_CSV_COLS` order. */
export function animalesTemplateRows(exampleSede: string): string[][] {
  return [
    [
      'AVI-001',
      'Pinta',
      'Saludable',
      'Avícola',
      'Gallina',
      'Leghorn',
      'Hembra',
      'Huevos para consumo, Reproducción',
      '2,1',
      '2025-06-01',
      'Gallinero 1',
      exampleSede,
      '',
      '25000',
      '2025-07-01',
      'Buena producción de huevos',
      '',
      '',
      '',
      '',
      '',
    ],
    [
      'BOV-001',
      'Lola',
      'Saludable',
      'Bovino',
      '',
      'Holstein',
      'Hembra',
      'Leche',
      '445,5',
      '2024-03-21',
      'Potrero 1',
      exampleSede,
      '',
      '2500000',
      '2024-04-01',
      'Buena producción de leche',
      '',
      '',
      '',
      '',
      '',
    ],
  ]
}

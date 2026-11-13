import { PURPOSE_LABEL } from '@/features/produccion/catalog'
import { headerIndex, parseMoneyCell } from '@/components/shared/importCommon'
import type { Facility } from '@/features/facilities/types'
import { parseCsvText, type CsvParseResult, type CsvPreviewRow } from '@/lib/csv'
import { todayInBogota } from '@/lib/dates'
import { resolveFacilityIdCSV } from './animalesService'
import { ANIMAL_SEXOS, type Animal } from './types'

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

const ID_RE = /^(BOV|POR|OVI|CAP|EQU|AVI|OTR)-\d{3}$/

/** A death is registered with Dar de baja > Muerte, so the import never takes Fallecido. */
export const ANIMAL_SALUDES_VIVO: Animal['salud'][] = [
  'Saludable',
  'En tratamiento',
  'Enfermo',
  'Cuarentena',
]

/** The backend animal note takes up to 2000 characters. */
export const ANIMAL_NOTES_MAX = 2000
const NOTES_MAX = ANIMAL_NOTES_MAX

export type ImportFacility = Pick<Facility, 'id' | 'name'> & { is_active?: boolean }

export interface ParseAnimalesContext {
  /** IDs already in the system: a row repeating one cannot be imported. */
  existingIds: string[]
  /** Facilities of the tenant, to resolve the optional Sede column by name. */
  facilities: ImportFacility[]
  /** Defaults to today in Bogotá; tests pin it. */
  today?: string
  /** The herd by code, to resolve the Madre column to an id. */
  mothers?: { id: string; code: string }[]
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
  const cId = headerIndex(hdr, 'ID')
  const cNom = headerIndex(hdr, 'Nombre')
  const cTip = headerIndex(hdr, 'Tipo')
  const cRaz = headerIndex(hdr, 'Raza')
  const cSex = headerIndex(hdr, 'Sexo')
  const cEsp = headerIndex(hdr, 'Especie')
  const cFin = headerIndex(hdr, 'Finalidad')
  const cMad = headerIndex(hdr, 'Madre')
  const cNac = headerIndex(hdr, 'Nacimiento')
  const cPes = headerIndex(hdr, 'Peso')
  const cPriceAdq = headerIndex(hdr, 'Precio adq.')
  const cAdq = headerIndex(hdr, 'Fecha adq.')
  const cSal = headerIndex(hdr, 'Salud')
  const cUbi = headerIndex(hdr, 'Ubicación')
  const cSede = headerIndex(hdr, 'Sede')
  const cNotas = headerIndex(hdr, 'Notas')

  const errors: string[] = []
  if (cId < 0) errors.push("Falta columna 'ID'.")
  if (cNom < 0) errors.push("Falta columna 'Nombre'.")
  if (cTip < 0) errors.push("Falta columna 'Tipo'.")
  if (cRaz < 0) errors.push("Falta columna 'Raza'.")
  if (cSex < 0) errors.push("Falta columna 'Sexo'.")
  if (cNac < 0) errors.push("Falta columna 'Nacimiento'.")
  if (cPes < 0) errors.push("Falta columna 'Peso'.")
  if (cPriceAdq < 0) errors.push("Falta columna 'Precio adq.'.")
  if (cAdq < 0) errors.push("Falta columna 'Fecha adq.'.")
  if (cSal < 0) errors.push("Falta columna 'Salud'.")
  if (cUbi < 0) errors.push("Falta columna 'Ubicación'.")

  const registeredSedes =
    facilities.length > 0
      ? `Sedes registradas: ${facilities.map((f) => f.name).join(', ')}`
      : 'No hay sedes registradas.'
  const hasSeveralSedes = facilities.filter((f) => f.is_active !== false).length > 1
  const sedeNameById = new Map(facilities.map((f) => [f.id, f.name]))
  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? '').trim() : '')
  const normalize = (s: string) => s.replace(/_/g, ' ').trim()
  const seen = new Set(existingIds)
  const valid: CsvPreviewRow<Animal>[] = []
  const invalid: CsvPreviewRow<Animal>[] = []

  table.slice(1).forEach((r, i) => {
    const id = cell(r, cId)
    const nombre = cell(r, cNom)
    const tipo = normalize(cell(r, cTip))
    const salud = normalize(cell(r, cSal)) as Animal['salud']
    const ubicacion = normalize(cell(r, cUbi))
    const priceRaw = cell(r, cPriceAdq)
    const price = parseMoneyCell(priceRaw, 'Precio adq.')
    const acquired_at = cell(r, cAdq)
    const rawRaza = cell(r, cRaz)
    const breedList = ANIMAL_RAZAS_BY_TIPO[tipo] ?? []
    const raza = breedList.find((b) => b.toLowerCase() === rawRaza.toLowerCase()) ?? rawRaza
    const extraErrors: string[] = []
    const especie = cell(r, cEsp)
    const rawFin = cell(r, cFin)
    const finalidades: string[] = []
    for (const label of rawFin
      .split(',')
      .map((x) => x.trim())
      .filter(Boolean)) {
      const key = (Object.keys(PURPOSE_LABEL) as (keyof typeof PURPOSE_LABEL)[]).find(
        (k) => k === label.toLowerCase() || PURPOSE_LABEL[k].toLowerCase() === label.toLowerCase(),
      )
      if (key) finalidades.push(key)
      else
        extraErrors.push(
          `Columna Finalidad: "${label}" no reconocida. Esperado: ${Object.values(PURPOSE_LABEL).join(', ')}`,
        )
    }
    const madreCode = cell(r, cMad)
    const madre = madreCode
      ? (mothers.find((m) => m.code.toLowerCase() === madreCode.toLowerCase())?.id ?? null)
      : null
    if (madreCode && !madre)
      extraErrors.push(`Columna Madre: "${madreCode}" no está registrada en Animales`)
    const rawSexo = cell(r, cSex)
    const sexo = ANIMAL_SEXOS.find((x) => x.toLowerCase() === rawSexo.toLowerCase())
    const nacimiento = cell(r, cNac)
    const rawPeso = cell(r, cPes)
    const sedeRaw = cell(r, cSede)
    const note = cell(r, cNotas)
    const facilityId = resolveFacilityIdCSV(sedeRaw, facilities)
    const peso = rawPeso !== '' ? Number(rawPeso.replace(/[^\d.-]/g, '')) || 0 : 0

    const rowErrors: string[] = [...extraErrors]
    if (!id) rowErrors.push('Columna ID: vacío, requerido')
    if (!nombre) rowErrors.push('Columna Nombre: vacío, requerido')
    if (!tipo) rowErrors.push('Columna Tipo: vacío, requerido')
    if (tipo && !(ANIMAL_TIPOS as string[]).includes(tipo))
      rowErrors.push(`Columna Tipo: "${tipo}" no reconocido: esperado: ${ANIMAL_TIPOS.join(', ')}`)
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
    if (!rawPeso) rowErrors.push('Columna Peso: vacío, requerido')
    if ('error' in price) rowErrors.push(price.error)
    if (!acquired_at) rowErrors.push('Columna Fecha adq.: vacío, requerido')
    else if (!/^\d{4}-\d{2}-\d{2}$/.test(acquired_at))
      rowErrors.push(`Columna Fecha adq.: "${acquired_at}" debe ser YYYY-MM-DD`)
    else if (acquired_at > today)
      rowErrors.push('Columna Fecha adq.: no puede ser una fecha futura')
    else if (nacimiento && acquired_at < nacimiento)
      rowErrors.push('Columna Fecha adq.: no puede ser anterior al nacimiento')
    if (!salud) rowErrors.push('Columna Salud: vacío, requerido')
    else if (salud === 'Fallecido')
      rowErrors.push(
        'Columna Salud: "Fallecido" no se importa. Registra la muerte con Dar de baja → Muerte',
      )
    else if (!ANIMAL_SALUDES_VIVO.includes(salud))
      rowErrors.push(
        `Columna Salud: "${salud}" no reconocido. Esperado: ${ANIMAL_SALUDES_VIVO.join(', ')} (o con guiones: En_tratamiento)`,
      )
    if (!ubicacion) rowErrors.push('Columna Ubicación: vacío, requerido')
    if (!sedeRaw && hasSeveralSedes)
      rowErrors.push('Columna Sede: vacía. Con más de una sede debes indicar la del animal')
    if (sedeRaw && facilityId === null)
      rowErrors.push(`Columna Sede: "${sedeRaw}" no es una sede registrada. ${registeredSedes}`)
    if (note.length > NOTES_MAX) rowErrors.push(`Columna Notas: máximo ${NOTES_MAX} caracteres`)
    if (id) {
      if (!ID_RE.test(id)) {
        rowErrors.push(`Columna ID: "${id}" formato inválido: debe ser PREFIJO-NNN (ej: BOV-001)`)
      } else {
        const prefix = id.split('-')[0]
        const expectedPrefix = TIPO_PREFIX[tipo]
        if (expectedPrefix && prefix !== expectedPrefix) {
          rowErrors.push(
            `Columna ID: prefijo "${prefix}" no corresponde al tipo "${tipo}": esperado "${expectedPrefix}"`,
          )
        } else if (seen.has(id)) {
          rowErrors.push(
            `Columna ID: "${id}" duplicado: ya existe en el sistema o se repite en el archivo`,
          )
        }
      }
    }

    const ok = rowErrors.length === 0
    if (ok) seen.add(id)
    const facility = sedeRaw ? (facilityId ?? undefined) : undefined
    const row: CsvPreviewRow<Animal> = {
      line: i + 2,
      ok,
      error: rowErrors.join('; '),
      cells: [
        id,
        nombre,
        tipo,
        especie,
        raza,
        sexo ?? rawSexo,
        rawFin,
        String(peso),
        ubicacion,
        (facility && sedeNameById.get(facility)) || sedeRaw || 'Sede activa',
        salud,
        nacimiento,
        madreCode,
        'value' in price ? String(price.value) : priceRaw || '-',
        acquired_at || '-',
        note,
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
            nacimiento,
            peso,
            salud,
            ubicacion,
            // Undefined when the file has no Sede column or the cell is blank: the
            // page fills it with the active facility, same as a manual create.
            facility,
            purchase_price: 'value' in price ? price.value : null,
            acquired_at,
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
      'BOV-001',
      'Lola',
      'Bovino',
      '',
      'Holstein',
      'Hembra',
      'Leche',
      '445',
      'Potrero 1',
      exampleSede,
      'Saludable',
      '2024-03-21',
      '',
      '2500000',
      '2024-04-01',
      'Buena producción de leche',
    ],
    [
      'POR-001',
      'Manchas',
      'Porcino',
      '',
      'Duroc',
      'Macho',
      'Carne',
      '120',
      'Corral 2',
      exampleSede,
      'Saludable',
      '2023-08-10',
      '',
      '800000',
      '2023-09-01',
      '',
    ],
  ]
}

import { describe, it, expect } from 'vitest'
import { ANIMAL_CSV_COLS, animalImportSpecs } from '@/features/animales/importSpecs'
import { canonicalHeader } from '@/components/shared/importCommon'
import { resolveFacilityIdCSV } from '@/features/animales/animalesService'

const specs = animalImportSpecs(
  ['Bovino', 'Otro'],
  ['Saludable'],
  { Bovino: ['Holstein'], Otro: [] },
  ['Finca El Rancho'],
)

describe('Animales import spec', () => {
  it('lists the columns in the order of the Animales table, the same as the template', () => {
    expect(specs.map((s) => s.col)).toEqual([...ANIMAL_CSV_COLS])
    expect(ANIMAL_CSV_COLS).toEqual([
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
  })

  it('requires the ID and types it as a unique identifier, not text', () => {
    const id = specs.find((s) => s.col === 'Identificador único')!
    expect(id.required).toBe(true)
    expect(id.type).toBe('id')
    expect(id.desc).toMatch(/tipo de animal/)
  })

  it('names Otro as the only free-text breed', () => {
    const raza = specs.find((s) => s.col === 'Raza')!.rule!
    expect(raza.rules).toContain('Otro es el único tipo con raza en texto libre')
  })

  it('asks for a registered sede by its exact name and lists them', () => {
    const sede = specs.find((s) => s.col === 'Sede')!.rule!
    expect(sede.values).toEqual(['Finca El Rancho'])
    expect(sede.rules?.join(' ')).toMatch(/sedes registradas en el sistema/)
  })
})

describe('Animales CSV headers and sede names', () => {
  it('reads the table names and the older underscore names as the same column', () => {
    expect(canonicalHeader('Precio_adq')).toBe(canonicalHeader('Precio adq.'))
    expect(canonicalHeader('Ubicacion')).toBe(canonicalHeader('Ubicación'))
    expect(canonicalHeader(' FECHA ADQ. ')).toBe(canonicalHeader('Fecha adq.'))
    expect(canonicalHeader('Código')).toBe(canonicalHeader('Identificador único'))
  })

  it('matches a sede ignoring case, accents and repeated spaces, never another name', () => {
    const facilities = [{ id: 'f1', name: 'Finca El Rancho' }]
    expect(resolveFacilityIdCSV('finca  el rancho', facilities)).toBe('f1')
    expect(resolveFacilityIdCSV('Fínca El Rancho', facilities)).toBe('f1')
    expect(resolveFacilityIdCSV('Finca El Rancho S.A.S', facilities)).toBeNull()
  })
})

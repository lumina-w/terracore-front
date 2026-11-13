import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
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
  })

  it('requires the ID and types it as a unique identifier, not text', () => {
    const id = specs.find((s) => s.col === 'ID')!
    expect(id.required).toBe(true)
    expect(id.type).toBe('id')
    expect(id.desc).toMatch(/tipo de animal/)
  })

  it('names Otro as the only free-text breed', () => {
    render(<>{specs.find((s) => s.col === 'Raza')!.note}</>)
    expect(screen.getByText(/única opción de texto libre/)).toBeInTheDocument()
  })

  it('asks for a registered sede by its exact name and lists them', () => {
    render(<>{specs.find((s) => s.col === 'Sede')!.note}</>)
    expect(screen.getByText(/sedes registradas en el sistema/)).toBeInTheDocument()
    expect(screen.getByText(/Finca El Rancho/)).toBeInTheDocument()
  })
})

describe('Animales CSV headers and sede names', () => {
  it('reads the table names and the older underscore names as the same column', () => {
    expect(canonicalHeader('Precio_adq')).toBe(canonicalHeader('Precio adq.'))
    expect(canonicalHeader('Ubicacion')).toBe(canonicalHeader('Ubicación'))
    expect(canonicalHeader(' FECHA ADQ. ')).toBe(canonicalHeader('Fecha adq.'))
    expect(canonicalHeader('Código')).toBe(canonicalHeader('ID'))
  })

  it('matches a sede ignoring case, accents and repeated spaces, never another name', () => {
    const facilities = [{ id: 'f1', name: 'Finca El Rancho' }]
    expect(resolveFacilityIdCSV('finca  el rancho', facilities)).toBe('f1')
    expect(resolveFacilityIdCSV('Fínca El Rancho', facilities)).toBe('f1')
    expect(resolveFacilityIdCSV('Finca El Rancho S.A.S', facilities)).toBeNull()
  })
})

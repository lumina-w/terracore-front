import { describe, it, expect } from 'vitest'
import { animalesToCsv } from '@/features/animales/animalesExport'
import { ANIMAL_CSV_COLS } from '@/features/animales/importSpecs'
import { parseAnimalesCsv } from '@/features/animales/animalesCsv'
import type { Animal } from '@/features/animales/types'

const lola = {
  _uuid: 'u2',
  id: 'BOV-002',
  nombre: 'Lola',
  tipo: 'Bovino',
  especie: 'Bos taurus',
  raza: 'Holstein',
  sexo: 'Hembra',
  finalidades: ['leche', 'carne'],
  peso: 445.5,
  ubicacion: 'Potrero 1',
  facility: 'f1',
  salud: 'Saludable',
  nacimiento: '2024-03-21',
  madre: 'u1',
  purchase_price: 2500000,
  acquired_at: '2024-04-01',
  note: 'Mansa',
} as unknown as Animal

describe('animalesToCsv', () => {
  it('writes every value under its own column', () => {
    const csv = animalesToCsv(
      [lola],
      new Map([['f1', 'Finca El Rancho']]),
      new Map([['u1', 'Rosa']]),
    )
    const [head, line] = csv.split('\n')
    expect(head).toBe(ANIMAL_CSV_COLS.join(','))
    const byCol = Object.fromEntries(
      ANIMAL_CSV_COLS.map((c, i) => [
        c,
        line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)![i].replace(/,$/, ''),
      ]),
    )
    expect(byCol).toMatchObject({
      'Identificador único': 'BOV-002',
      Especie: 'Bos taurus',
      Raza: 'Holstein',
      Sexo: 'Hembra',
      'Finalidad productiva': '"Leche,Carne"',
      Peso: '"445,5"',
      Sede: 'Finca El Rancho',
      Madre: 'Rosa',
      'Notas del animal': 'Mansa',
    })
  })

  it('exports a file that imports back', () => {
    const csv = animalesToCsv(
      [lola],
      new Map([['f1', 'Finca El Rancho']]),
      new Map([['u1', 'Rosa']]),
    )
    const { rows, errors } = parseAnimalesCsv(csv, {
      existingIds: [],
      facilities: [{ id: 'f1', name: 'Finca El Rancho' }],
      today: '2026-01-01',
      mothers: [{ id: 'u1', code: 'BOV-001', nombre: 'Rosa' }],
    })
    expect(errors).toEqual([])
    expect(rows[0].error).toBe('')
    expect(rows[0].data).toMatchObject({
      // Only birds carry a species: a bovine's comes back empty.
      especie: '',
      finalidades: ['leche', 'carne'],
      madre: 'u1',
      peso: 445.5,
    })
  })
})

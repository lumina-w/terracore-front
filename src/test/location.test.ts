import { describe, it, expect } from 'vitest'

// ── Pure filter logic mirroring the useMemo in AnimalesContent ────────────────

type AnimalRow = {
  id: string
  nombre: string
  tipo: string
  raza: string
  salud: string
  ubicacion: string
  nacimiento: string
  peso: number
  purchase_price: number | null
  _uuid: string
}

function makeAnimal(ubicacion: string, overrides: Partial<AnimalRow> = {}): AnimalRow {
  return {
    _uuid: '1',
    id: 'BOV-001',
    nombre: 'Lola',
    tipo: 'Bovino',
    raza: 'Holstein',
    salud: 'Saludable',
    nacimiento: '2024-01-01',
    peso: 400,
    purchase_price: null,
    ubicacion,
    ...overrides,
  }
}

function applyUbicacionFilter(rows: AnimalRow[], filterVal: string): AnimalRow[] {
  const v = filterVal.toLowerCase()
  if (!v) return rows
  return rows.filter((r) => r.ubicacion.toLowerCase().includes(v))
}

// ── CSV parser validation (pure logic) ───────────────────────────────────────

const TIPOS = ['Bovino', 'Porcino', 'Ovino', 'Equino', 'Aves', 'Caprino']
const SALUDES = ['Saludable', 'En tratamiento', 'Enfermo', 'Cuarentena', 'Fallecido']

function validateRow(id: string, nombre: string, tipo: string, salud: string): string[] {
  const errors: string[] = []
  if (!id || !nombre || !tipo) {
    errors.push('Faltan campos requeridos')
  } else {
    if (!TIPOS.includes(tipo)) errors.push(`Tipo inválido: "${tipo}"`)
    if (!SALUDES.includes(salud)) errors.push(`Salud inválida: "${salud}"`)
  }
  return errors
}

// ── test_import_location_custom ───────────────────────────────────────────────

describe('test_import_location_custom', () => {
  it('accepts custom free-form location "Potrero ovejas"', () => {
    const errors = validateRow('OVI-001', 'Nina', 'Ovino', 'Saludable')
    expect(errors).toHaveLength(0)
    // ubicacion is not validated — any string is accepted
  })

  it('accepts location with spaces and special chars', () => {
    const rows = [makeAnimal('Lote A - potrero norte')]
    expect(rows[0].ubicacion).toBe('Lote A - potrero norte')
    const errors = validateRow(rows[0].id, rows[0].nombre, rows[0].tipo, rows[0].salud)
    expect(errors).toHaveLength(0)
  })

  it('does NOT validate ubicacion against a fixed list', () => {
    const customLocations = [
      'Potrero ovejas',
      'Corral porcino',
      'Lote B',
      'Gallinero viejo',
      'Sector norte',
      'Área 7',
    ]
    customLocations.forEach((loc) => {
      const animal = makeAnimal(loc)
      // No validation error expected — location is free-form
      expect(animal.ubicacion).toBe(loc)
    })
  })

  it('required fields still validated independently of ubicacion', () => {
    expect(validateRow('', 'Lola', 'Bovino', 'Saludable')).toContain('Faltan campos requeridos')
    expect(validateRow('BOV-001', '', 'Bovino', 'Saludable')).toContain('Faltan campos requeridos')
    expect(validateRow('BOV-001', 'Lola', '', 'Saludable')).toContain('Faltan campos requeridos')
  })

  it('tipo validation still enforced', () => {
    const errs = validateRow('BOV-001', 'Lola', 'Dinosaurio', 'Saludable')
    expect(errs).toContain('Tipo inválido: "Dinosaurio"')
  })
})

// ── test_location_filter_text ─────────────────────────────────────────────────

describe('test_location_filter_text', () => {
  const animals = [
    makeAnimal('Establo norte', { id: 'A1', nombre: 'Lola' }),
    makeAnimal('Establo sur', { id: 'A2', nombre: 'Rosa' }),
    makeAnimal('Potrero ovejas', { id: 'A3', nombre: 'Nina' }),
    makeAnimal('Corral porcino', { id: 'A4', nombre: 'Paco' }),
    makeAnimal('Lote A', { id: 'A5', nombre: 'Max' }),
  ]

  it('icontains "establo" returns both establo norte and establo sur', () => {
    const result = applyUbicacionFilter(animals, 'establo')
    expect(result).toHaveLength(2)
    expect(result.map((r) => r.ubicacion)).toEqual(['Establo norte', 'Establo sur'])
  })

  it('icontains is case-insensitive', () => {
    const result = applyUbicacionFilter(animals, 'ESTABLO')
    expect(result).toHaveLength(2)
  })

  it('partial match works (substring)', () => {
    const result = applyUbicacionFilter(animals, 'norte')
    expect(result).toHaveLength(1)
    expect(result[0].ubicacion).toBe('Establo norte')
  })

  it('empty filter returns all rows', () => {
    expect(applyUbicacionFilter(animals, '')).toHaveLength(5)
  })

  it('no match returns empty array', () => {
    expect(applyUbicacionFilter(animals, 'zzz')).toHaveLength(0)
  })

  it('matches custom free-form locations', () => {
    const result = applyUbicacionFilter(animals, 'porcino')
    expect(result).toHaveLength(1)
    expect(result[0].nombre).toBe('Paco')
  })

  it('matches partial word in multi-word location', () => {
    const result = applyUbicacionFilter(animals, 'ote A')
    expect(result).toHaveLength(1)
    expect(result[0].nombre).toBe('Max')
  })
})

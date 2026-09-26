export type BackendAnimal = {
  id: string
  code: string
  name: string
  type: 'bovino' | 'porcino' | 'ovino' | 'caprino' | 'equino' | 'avicola' | 'otro'
  breed: string
  birth_date: string | null
  weight_kg: string | null
  health_status: 'sano' | 'enfermo' | 'en_tratamiento' | 'cuarentena' | 'fallecido'
  location: string
  facility?: string | null
  purchase_price?: string | null
  created_at?: string
  note?: string | null
}

export type Animal = {
  _uuid: string
  id: string
  nombre: string
  _dirty?: boolean
  tipo: 'Bovino' | 'Porcino' | 'Ovino' | 'Caprino' | 'Equino' | 'Avícola' | 'Otro'
  raza: string
  nacimiento: string
  peso: number
  salud: 'Saludable' | 'En tratamiento' | 'Enfermo' | 'Cuarentena' | 'Fallecido'
  ubicacion: string
  facility?: string | null
  purchase_price?: number | null
  created_at?: string
  note?: string | null
}

export type Condicion = 'Bueno' | 'Regular' | 'En mantenimiento' | 'Fuera de servicio'

export interface BackendTool {
  id: string
  code: string
  name: string
  condition: 'bueno' | 'regular' | 'en_mantenimiento' | 'fuera_de_servicio'
  last_maintenance: string | null
  notes: string
  purchase_cost?: string | null
  maintenance_cost?: string | null
  facility?: string | null
  created_at?: string
}

export interface Herramienta {
  _uuid: string
  id: string
  nombre: string
  _dirty?: boolean
  condicion: Condicion
  ultimoMantenimiento: string
  notas: string
  purchase_cost?: number | null
  maintenance_cost?: number | null
  facility?: string | null
  createdAt?: string
}

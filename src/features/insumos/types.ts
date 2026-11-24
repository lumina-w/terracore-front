export interface BackendSupply {
  id: string
  code: string
  name: string
  category:
    | 'alimento'
    | 'medicamento'
    | 'vacuna'
    | 'fertilizante'
    | 'pesticida'
    | 'combustible'
    | 'forraje'
    | 'semillas'
    | 'limpieza'
    | 'suplementos'
    | 'otro'
  quantity: string
  min_quantity: string
  unit: string
  supplier: string
  /** Place inside the facility (warehouse, shelf). Empty on supplies saved before it existed. */
  location?: string
  last_purchase: string | null
  is_low_stock: boolean
  unit_cost?: string | null
  sale_date?: string | null
  sale_unit_price?: string | null
  sale_total?: string | null
  sale_customer?: string
  nota?: string | null
  facility?: string | null
  content_per_unit?: string | null
  content_unit?: string
  created_at?: string
}

export interface BackendStockMovement {
  id: string
  /** Supply uuid and a few of its fields. Absent on backends that predate them. */
  supply?: string
  supply_name?: string
  supply_code?: string
  supply_unit?: string
  /** The supply's current stock, not the stock after this movement. */
  supply_quantity?: string
  tipo: 'entrada' | 'salida'
  cantidad: string
  cantidad_anterior: string
  cantidad_nueva: string
  nota: string
  reason?: string
  user_id?: number | string | null
  user_name: string | null
  user_full_name?: string | null
  /** Read-only. An entrada carries the supply's unit cost at that moment; null on older rows. */
  unit_cost?: string | null
  sale_date?: string | null
  sale_unit_price?: string | null
  sale_total?: string | null
  sale_customer?: string
  created_at: string
}

export interface StockMovement {
  id: string
  tipo: 'entrada' | 'salida'
  cantidad: number
  cantidadAnterior: number
  cantidadNueva: number
  nota: string
  reason?: string
  userId: string | null
  userEmail: string | null
  userName: string | null
  userFullName: string | null
  /** Unit cost the entrada carried (read-only). Null when the movement has none. */
  unitCost: number | null
  saleDate?: string | null
  saleUnitPrice?: number | null
  saleTotal?: number | null
  saleCustomer?: string
  createdAt: string
}

export interface Insumo {
  _uuid: string
  id: string
  nombre: string
  _dirty?: boolean
  categoria:
    | 'Alimento'
    | 'Medicamento'
    | 'Vacuna'
    | 'Fertilizante'
    | 'Pesticida'
    | 'Combustible'
    | 'Forraje'
    | 'Semillas'
    | 'Limpieza'
    | 'Suplementos'
    | 'Otro'
  cantidad: number
  minimo: number
  unidad: string
  proveedor: string
  ubicacion?: string
  ultimaCompra: string
  unit_cost?: number | null
  nota?: string | null
  facility?: string | null
  /** Presentation equivalence: one `unidad` holds this much of `contenidoUnidad` (1 caja = 200 ml). */
  contenidoPorUnidad?: number | null
  contenidoUnidad?: string
  createdAt?: string
}

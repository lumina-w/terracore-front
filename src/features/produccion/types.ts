export type SupplyItem = {
  name: string
  quantity: number
  unit: string
}

export type BackendBatch = {
  id: string
  batch_code: string
  date: string
  product_type: 'leche' | 'huevo' | 'cultivo' | 'carne' | 'queso' |
                'miel' | 'lana' | 'frutas' | 'hortalizas' | 'cafe' | 'otro'
  quantity: string
  unit: string
  supplies_used: SupplyItem[]
  responsible: string
  hours_worked: string | null
  cost: string | null
  notes: string
  sale_price?: string | null
}

export type LoteProd = {
  _uuid: string
  id: string              // batch_code
  _dirty?: boolean
  fecha: string           // date
  producto: string        // display name del product_type
  cantidad: number
  unidad: string
  suppliesUsed: SupplyItem[]
  responsable: string
  horas: number | null
  costo: number | null
  notas: string
  sale_price?: number | null
}

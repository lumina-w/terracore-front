export interface BackendSupply {
  id: string;
  code: string;
  name: string;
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
    | 'otro';
  quantity: string;
  min_quantity: string;
  unit: string;
  supplier: string;
  last_purchase: string | null;
  is_low_stock: boolean;
  unit_cost?: string | null;
  note?: string | null;
}

export interface Insumo {
  _uuid: string;
  id: string;
  nombre: string;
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
    | 'Otro';
  cantidad: number;
  minimo: number;
  unidad: string;
  proveedor: string;
  ultimaCompra: string;
  unit_cost?: number | null;
  nota?: string | null;
}

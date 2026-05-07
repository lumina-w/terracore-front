export type Condicion = 'Bueno' | 'Regular' | 'En mantenimiento' | 'Fuera de servicio'

export interface BackendTool {
  id: string;
  code: string;
  name: string;
  condition: 'bueno' | 'regular' | 'en_mantenimiento' | 'fuera_de_servicio';
  last_maintenance: string | null;
  notes: string;
}

export interface Herramienta {
  _uuid: string;
  id: string;
  nombre: string;
  condicion: Condicion;
  ultimoMantenimiento: string;
  notas: string;
}

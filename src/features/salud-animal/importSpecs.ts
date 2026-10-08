import type { ImportColumnSpec } from '@/components/shared/importSpec'

/** Vaccination import columns that may be left empty (empty = No); every other one is required. */
export const VAC_OPTIONAL_COLS = ['Proxima_aplicada']

export const VAC_SPECS: ImportColumnSpec[] = [
  {
    col: 'Animal',
    required: !VAC_OPTIONAL_COLS.includes('Animal'),
    type: 'text',
    desc: 'Código del animal ya registrado',
    ex: 'BOV-001',
    note: 'Debe existir en Animales',
  },
  {
    col: 'Vacuna',
    required: !VAC_OPTIONAL_COLS.includes('Vacuna'),
    type: 'text',
    desc: 'Nombre de la vacuna o tratamiento',
    ex: 'Aftosa',
    note: null,
  },
  {
    col: 'Fecha_aplicacion',
    required: !VAC_OPTIONAL_COLS.includes('Fecha_aplicacion'),
    type: 'date',
    desc: 'Fecha en que se aplicó',
    ex: '2025-03-14',
    note: 'Solo YYYY-MM-DD. No puede ser futura',
  },
  {
    col: 'Fecha_vencimiento',
    required: !VAC_OPTIONAL_COLS.includes('Fecha_vencimiento'),
    type: 'date',
    desc: 'Fecha de vencimiento o próxima dosis',
    ex: '2026-03-14',
    note: 'Solo YYYY-MM-DD',
  },
  {
    col: 'Proxima_aplicada',
    required: !VAC_OPTIONAL_COLS.includes('Proxima_aplicada'),
    type: 'bool',
    desc: 'La próxima dosis ya se aplicó',
    ex: 'No',
    note: 'Sí o No. Vacío = No',
  },
  {
    col: 'Dosis',
    required: !VAC_OPTIONAL_COLS.includes('Dosis'),
    type: 'number',
    desc: 'Cantidad aplicada',
    ex: '2',
    note: 'Solo números, máximo 3 decimales con coma o punto',
  },
  {
    col: 'Unidad',
    required: !VAC_OPTIONAL_COLS.includes('Unidad'),
    type: 'text',
    desc: 'Unidad de la dosis',
    ex: 'ml',
    note: null,
  },
  {
    col: 'Resultado',
    required: !VAC_OPTIONAL_COLS.includes('Resultado'),
    type: 'option',
    desc: 'Resultado del tratamiento',
    ex: 'exitoso',
    note: 'Uno de: exitoso, reaccion, pendiente',
  },
  {
    col: 'Costo',
    required: !VAC_OPTIONAL_COLS.includes('Costo'),
    type: 'number',
    desc: 'Costo del tratamiento en COP',
    ex: '25000',
    note: 'Número mayor o igual a 0 (0 si no tuvo costo), sin $ ni puntos',
  },
]

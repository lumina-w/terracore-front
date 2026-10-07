import type { ImportColumnSpec } from '@/components/shared/importSpec'

/** Herramientas import columns that may be left empty; every other one is required. */
export const TOOL_OPTIONAL_COLS = ['Notas', 'Sede']

export function toolImportSpecs(CONDICIONES: readonly string[]): ImportColumnSpec[] {
  return [
    {
      col: 'ID',
      required: !TOOL_OPTIONAL_COLS.includes('ID'),
      type: 'text',
      desc: 'Identificador único de la herramienta',
      ex: 'HER-016',
      note: 'No puede repetirse en el archivo ni existir ya en el sistema',
    },
    {
      col: 'Nombre',
      required: !TOOL_OPTIONAL_COLS.includes('Nombre'),
      type: 'text',
      desc: 'Nombre de la herramienta',
      ex: 'Tractor New Holland',
      note: null,
    },
    {
      col: 'Condicion',
      required: !TOOL_OPTIONAL_COLS.includes('Condicion'),
      type: 'option',
      desc: 'Estado de la herramienta',
      ex: 'Bueno',
      note: `Exactamente uno de: ${CONDICIONES.join(', ')}`,
    },
    {
      col: 'UltimoMantenimiento',
      required: !TOOL_OPTIONAL_COLS.includes('UltimoMantenimiento'),
      type: 'date',
      desc: 'Fecha del último mantenimiento',
      ex: '2026-04-01',
      note: 'Solo YYYY-MM-DD',
    },
    {
      col: 'CostoCompra',
      required: !TOOL_OPTIONAL_COLS.includes('CostoCompra'),
      type: 'number',
      desc: 'Costo de adquisición en COP',
      ex: '85000000',
      note: 'Número mayor o igual a 0, hasta 2 decimales. Escribe 0 si no tuvo costo',
    },
    {
      col: 'CostoMantenimiento',
      required: !TOOL_OPTIONAL_COLS.includes('CostoMantenimiento'),
      type: 'number',
      desc: 'Costo del último mantenimiento en COP',
      ex: '350000',
      note: 'Número mayor o igual a 0, hasta 2 decimales. Escribe 0 si no tuvo costo',
    },
    {
      col: 'Notas',
      required: !TOOL_OPTIONAL_COLS.includes('Notas'),
      type: 'text',
      desc: 'Observaciones sobre la herramienta',
      ex: 'Revisar el hidráulico',
      note: null,
    },
    {
      col: 'Sede',
      required: !TOOL_OPTIONAL_COLS.includes('Sede'),
      type: 'text',
      desc: 'Sede a la que pertenece la herramienta',
      ex: 'Bodega principal',
      note: 'Opcional — nombre exacto de una sede existente; vacía usa la sede activa',
    },
  ]
}

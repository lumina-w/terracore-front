/**
 * Minimum widths of table columns, by what the column holds. Every module table
 * sits in an `overflow-x-auto` box, so a narrow screen scrolls sideways instead
 * of squeezing text into a sliver. The class strings are written out in full so
 * Tailwind sees them.
 */
export const COL_MIN_W = {
  /** Codes and ids: shrink to content width. */
  code: 'w-px whitespace-nowrap',
  /** Dates: shrink to content width. */
  date: 'w-auto',
  /** Money and numbers: shrink to content width. */
  number: 'w-auto',
  /** Short text and statuses: shrink to content width. */
  short: 'w-auto',
  /** Names and people: fit content, cap wrapping to 2 lines in NameCell. */
  name: 'w-auto',
  /** Notes and long text: fit content, wrap into up to 2 lines. */
  long: 'w-auto',
  /** Row actions: shrink to content width. */
  actions: 'w-px whitespace-nowrap',
} as const

const strip = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

const ACTIONS = /^(acciones|actions)?$/
const CODE = /^(id|codigo|code|lote|#|nit|factura)$/
const LONG =
  /(notas?|observ|descripcion|detalle|concepto|motivo|causa|vinculado|resultado|direccion)/
const DATE = /(fecha|nacimiento|siembra|vencimiento|ingreso|aplicada|proxima|date|creado)/
const NUMBER =
  /(cantidad|anterior|nuevo|peso|precio|costo|total|valor|monto|horas|hectareas|stock|margen|ingreso|items|dosis|saldo)/
const NAME =
  /(nombre|producto|proveedor|responsable|insumo|usuario|correo|email|veterinario|animal|vacuna|cultivo|herramienta|contacto|sede|ubicacion|raza|registro|cargo|rol|telefono)/

/**
 * Min-width class for a column. `key` is the column key or its label;
 * `numeric` and `kind` (the filter kind) refine the guess when the caller knows.
 */
export function colMinWidth(key: string, opts: { numeric?: boolean; kind?: string } = {}): string {
  const k = strip(key).trim()
  if (ACTIONS.test(k)) return COL_MIN_W.actions
  if (CODE.test(k)) return COL_MIN_W.code
  if (opts.kind === 'date' || DATE.test(k)) return COL_MIN_W.date
  if (LONG.test(k)) return COL_MIN_W.long
  if (opts.numeric || opts.kind === 'number' || NUMBER.test(k)) return COL_MIN_W.number
  if (NAME.test(k)) return COL_MIN_W.name
  return COL_MIN_W.short
}

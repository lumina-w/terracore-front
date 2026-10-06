/**
 * Minimum widths of table columns, by what the column holds. Every module table
 * sits in an `overflow-x-auto` box, so a narrow screen scrolls sideways instead
 * of squeezing text into a sliver. The class strings are written out in full so
 * Tailwind sees them.
 */
export const COL_MIN_W = {
  /** Codes and ids. */
  code: 'min-w-[7rem]',
  /** Dates. */
  date: 'min-w-[8rem]',
  /** Money and numbers. */
  number: 'min-w-[7.5rem]',
  /** Short text and statuses. */
  short: 'min-w-[8.5rem]',
  /** Names and people. */
  name: 'min-w-[12rem]',
  /** Notes and long text. */
  long: 'min-w-[15rem]',
  /** Row actions. */
  actions: 'min-w-[6rem]',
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
  if (opts.kind === 'daterange' || DATE.test(k)) return COL_MIN_W.date
  if (LONG.test(k)) return COL_MIN_W.long
  if (opts.numeric || opts.kind === 'range' || opts.kind === 'numrange' || NUMBER.test(k))
    return COL_MIN_W.number
  if (NAME.test(k)) return COL_MIN_W.name
  return COL_MIN_W.short
}

/**
 * Turns a failed API response into the message the user should read.
 *
 * The backend's exception handler (`backend/core/exception_handler.py`) writes
 * every error as `{"detail": "...", "errors": {field: [messages]}}`, and for a
 * field error it fills `detail` with a generic summary ("Hay errores en los
 * campos enviados...") placed before `errors`. Reading the first value of the
 * body therefore always showed that summary and never the message that says
 * what is wrong, so the specific field message wins here and `detail` is the
 * fallback. The field name is not prepended: the messages are already written
 * for the user in Spanish, and that is what the UI showed before the handler.
 *
 * Shapes it understands, all from the backend:
 * - `{"detail": "...", "errors": {"code": ["..."]}}`, field errors.
 * - `{"detail": "...", "errors": {"items": {"1": {"unit_cost": ["..."]}}}}`,
 *   nested `many=True` serializers, indexed by the position of the bad item.
 * - `{"detail": "..."}` plus optional numeric context (`available`, ...).
 * - `{"detail": {"message": "...", ...}}`, the plan gate (`ModuleNotAvailableError`).
 * - `{"created": 0, "errors": [{"row": 1, "detail": "..."}], "total": 1}`,
 *   the imports of supplies, tools and production, which skip the handler.
 * - `{"status": "VALIDATION_FAILED", "errors": [{"row": 1, "fields": {...}}],
 *   "message": "..."}`, the imports of animals and crops.
 * - `{"field": ["..."]}`, a view that returns serializer errors directly.
 *
 * Only strings are ever returned: a number such as `created: 0` is context,
 * not a message, and used to reach the toast as "0".
 */

export class ApiError extends Error {
  readonly status: number
  /** The parsed JSON body, or null when the response had none. */
  readonly body: unknown

  constructor(status: number, message: string, body: unknown = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/** First user-facing string inside an error value, depth first. */
function firstMessage(value: unknown): string | null {
  const direct = text(value)
  if (direct) return direct

  if (Array.isArray(value)) {
    for (const item of value) {
      const found = firstMessage(item)
      if (found) return found
    }
    return null
  }

  if (!isRecord(value)) return null

  // An import row: {"row": 3, "detail": "..."} or {"row": 3, "fields": {...}}.
  if (typeof value.row === 'number') {
    const rest = Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'row'))
    const found = text(rest.detail) ?? firstMessage(rest)
    return found ? `Fila ${value.row}: ${found}` : null
  }

  for (const item of Object.values(value)) {
    const found = firstMessage(item)
    if (found) return found
  }
  return null
}

/** The message carried by an error body, or null when it carries none. */
export function apiErrorMessage(body: unknown): string | null {
  const direct = text(body)
  if (direct) return direct
  if (!isRecord(body)) return null

  const fieldMessage = firstMessage(body.errors)
  if (fieldMessage) return fieldMessage

  const detail = text(body.detail) ?? (isRecord(body.detail) ? text(body.detail.message) : null)
  if (detail) return detail

  const summary = text(body.message)
  if (summary) return summary

  // A body that skipped the handler: {"field": ["..."]}, non_field_errors, ...
  // Top-level strings are left out on purpose: they are codes such as
  // "status": "VALIDATION_FAILED", not messages.
  for (const value of Object.values(body)) {
    if (Array.isArray(value) || isRecord(value)) {
      const found = firstMessage(value)
      if (found) return found
    }
  }
  return null
}

function fallbackMessage(status: number): string {
  if (status >= 500)
    return `Ocurrió un error en el servidor (${status}). Intenta de nuevo más tarde.`
  if (status === 403) return 'No tienes permiso para realizar esta acción.'
  return `No se pudo completar la solicitud (${status}). Intenta de nuevo.`
}

/** Reads the body of a non-2xx response and builds the error to throw. */
export async function toApiError(response: Response): Promise<ApiError> {
  let body: unknown = null
  try {
    body = await response.json()
  } catch {
    // Not JSON (an nginx error page, an empty 502): the status says enough.
  }
  return new ApiError(
    response.status,
    apiErrorMessage(body) ?? fallbackMessage(response.status),
    body,
  )
}

export async function throwApiError(response: Response): Promise<never> {
  throw await toApiError(response)
}

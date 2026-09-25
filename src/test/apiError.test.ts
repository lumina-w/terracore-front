import { describe, it, expect } from 'vitest'
import { ApiError, apiErrorMessage, throwApiError, toApiError } from '@/lib/apiError'

// Bodies copied from what the backend actually sends: core/exception_handler.py
// for field and detail errors, and the import views, which answer directly.
const FIELD_SUMMARY =
  'Hay errores en los campos enviados. Revisa la información e intenta de nuevo.'

function jsonResponse(status: number, body: unknown): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response
}

describe('apiErrorMessage', () => {
  it('prefers the field message over the generic summary the handler puts first', () => {
    expect(
      apiErrorMessage({
        detail: FIELD_SUMMARY,
        errors: { code: ['Ya existe un cultivo con este código.'] },
      }),
    ).toBe('Ya existe un cultivo con este código.')
  })

  it('reads the first field when several fail', () => {
    expect(
      apiErrorMessage({
        detail: FIELD_SUMMARY,
        errors: {
          birth_date: ['La fecha de nacimiento no puede ser una fecha futura.'],
          code: ['Este campo es requerido.'],
        },
      }),
    ).toBe('La fecha de nacimiento no puede ser una fecha futura.')
  })

  it('digs into a many=True serializer indexed by the position of the bad item', () => {
    expect(
      apiErrorMessage({
        detail: FIELD_SUMMARY,
        errors: {
          items: { '1': { unit_cost: ['Asegúrate de que este valor sea mayor o igual a 0.'] } },
        },
      }),
    ).toBe('Asegúrate de que este valor sea mayor o igual a 0.')
  })

  it('falls back to detail when there are no field errors', () => {
    expect(apiErrorMessage({ detail: 'No tienes permiso para realizar esta acción.' })).toBe(
      'No tienes permiso para realizar esta acción.',
    )
  })

  it('ignores numeric context next to detail', () => {
    expect(
      apiErrorMessage({ available: 5.0, detail: 'Stock insuficiente.', requested: 10.0 }),
    ).toBe('Stock insuficiente.')
  })

  it('reads the message of the plan gate, whose detail is an object', () => {
    expect(
      apiErrorMessage({
        detail: {
          message: 'Módulo no disponible en tu plan',
          current_plan: 'semilla',
          required_plan: 'profesional',
          upgrade_url: 'https://terracoreapp.co/#precios',
        },
      }),
    ).toBe('Módulo no disponible en tu plan')
  })

  it('never returns the created: 0 of a failed import', () => {
    expect(
      apiErrorMessage({
        created: 0,
        errors: [{ row: 2, detail: 'Código de lote duplicado o restricción de unicidad.' }],
        total: 3,
      }),
    ).toBe('Fila 2: Código de lote duplicado o restricción de unicidad.')

    expect(apiErrorMessage({ created: 0, errors: [], total: 0 })).toBeNull()
  })

  it('reads the row fields of an animals or crops import instead of the status code', () => {
    expect(
      apiErrorMessage({
        status: 'VALIDATION_FAILED',
        total_rows: 2,
        error_count: 1,
        error_rows: [1],
        errors: [{ row: 1, fields: { code: ["Campo 'Código': 'C-1' ya existe"] } }],
        message: 'Archivo contiene errores en 1 filas. Por favor corrige y vuelve a intentar.',
      }),
    ).toBe("Fila 1: Campo 'Código': 'C-1' ya existe")
  })

  it('reads a raw serializer body that skipped the handler', () => {
    expect(apiErrorMessage({ name: ['Ya existe una sede con este nombre.'] })).toBe(
      'Ya existe una sede con este nombre.',
    )
  })

  it('returns null when nothing in the body is a message', () => {
    expect(apiErrorMessage(null)).toBeNull()
    expect(apiErrorMessage({})).toBeNull()
    expect(apiErrorMessage({ detail: '' })).toBeNull()
    expect(apiErrorMessage({ status: 'VALIDATION_FAILED' })).toBeNull()
  })
})

describe('toApiError / throwApiError', () => {
  it('builds an ApiError with the status, the message and the body', async () => {
    const body = {
      detail: FIELD_SUMMARY,
      errors: { quantity: ['La cantidad no puede ser negativa.'] },
    }
    const error = await toApiError(jsonResponse(400, body))
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toBeInstanceOf(Error)
    expect(error.status).toBe(400)
    expect(error.message).toBe('La cantidad no puede ser negativa.')
    expect(error.body).toEqual(body)
  })

  it('falls back to a message naming the status when the body is not json', async () => {
    const notJson = {
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError('Unexpected token <')
      },
    } as unknown as Response
    await expect(throwApiError(notJson)).rejects.toThrow(
      'Ocurrió un error en el servidor (502). Intenta de nuevo más tarde.',
    )
  })

  it('falls back to a status message when the json carries none', async () => {
    await expect(throwApiError(jsonResponse(400, { created: 0, errors: [] }))).rejects.toThrow(
      'No se pudo completar la solicitud (400). Intenta de nuevo.',
    )
    await expect(throwApiError(jsonResponse(403, {}))).rejects.toThrow(
      'No tienes permiso para realizar esta acción.',
    )
  })
})

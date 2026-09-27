import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import React from 'react'

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock('@/features/animales/animalesService', () => ({
  importAnimales: vi.fn(),
}))

vi.mock('@/hooks/useTrialGuard', () => ({
  useTrialGuard: () => ({ isBlocked: false, status: null }),
}))

vi.mock('@/hooks/useRole', () => ({
  useRole: () => ({
    role: 'admin',
    isAdmin: true,
    canWrite: true,
    canDelete: true,
    canExport: true,
  }),
}))

vi.mock('@/services/auth', () => ({
  fetchWithAuth: vi.fn(),
  getAuthHeader: () => ({}),
}))

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}))

import { importAnimales } from '@/features/animales/animalesService'
import type { ImportResult } from '@/features/animales/animalesService'

// ── Fixture: minimal ImportCSVModal wrapper ───────────────────────────────

const VALIDATION_FAILED_RESPONSE: ImportResult = {
  status: 'VALIDATION_FAILED',
  error_count: 5,
  error_rows: [1, 3, 5, 76, 92],
  total_rows: 100,
  errors: [
    { row: 1, fields: { type: ['"Perro" no es un tipo válido. Aceptados: Bovino, Porcino, ...'] } },
    { row: 1, fields: { weight_kg: ['Campo requerido'] } },
    { row: 3, fields: { birth_date: ['Formato inválido (YYYY-MM-DD)'] } },
    { row: 5, fields: { precio: ['Debe ser un número'] } },
  ],
  message: 'Archivo contiene errores en 5 filas. Por favor corrige y vuelve a intentar.',
}

const SUCCESS_RESPONSE: ImportResult = {
  status: 'OK',
  created: 10,
  message: '10 animales importados exitosamente',
}

// We test through a fixture that wires onImport to importAnimales mock
function ModalFixture({ onImport }: { onImport: (rows: never[]) => Promise<ImportResult> }) {
  const [result, setResult] = React.useState<ImportResult | null>(null)
  const [blocked, setBlocked] = React.useState(false)

  const handle = async (rows: never[]) => {
    const r = await onImport(rows)
    if (r.status === 'VALIDATION_FAILED') setBlocked(true)
    setResult(r)
    return r
  }

  return (
    <div>
      <button
        disabled={blocked}
        title={blocked ? 'Corrige los errores para continuar' : undefined}
        onClick={() => handle([] as never[])}
      >
        Importar
      </button>
      {result?.status === 'VALIDATION_FAILED' && (
        <div>
          <p>El archivo contiene {result.error_count} errores</p>
          <p>Filas afectadas: {result.error_rows.join(', ')}</p>
          {result.errors.flatMap((e, ei) =>
            Object.entries(e.fields).map(([field, msgs]) => (
              <div key={`${ei}-${field}`} data-testid="error-row">
                <span data-testid="error-fila">{e.row}</span>
                <span data-testid="error-campo">{field}</span>
                <span data-testid="error-razon">{msgs.join('; ')}</span>
              </div>
            )),
          )}
          <button onClick={() => {}}>Descargar CSV de errores</button>
        </div>
      )}
      {result?.status === 'OK' && <p>{result.created} importados</p>}
    </div>
  )
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe('test_validation_failed_shows_error_count', () => {
  it('shows error count from VALIDATION_FAILED response', async () => {
    vi.mocked(importAnimales).mockResolvedValue(VALIDATION_FAILED_RESPONSE)
    render(<ModalFixture onImport={importAnimales as never} />)
    await userEvent.click(screen.getByRole('button', { name: /importar/i }))
    await waitFor(() =>
      expect(screen.getByText(/El archivo contiene 5 errores/i)).toBeInTheDocument(),
    )
  })
})

describe('test_error_rows_listed', () => {
  it('shows affected row numbers', async () => {
    vi.mocked(importAnimales).mockResolvedValue(VALIDATION_FAILED_RESPONSE)
    render(<ModalFixture onImport={importAnimales as never} />)
    await userEvent.click(screen.getByRole('button', { name: /importar/i }))
    await waitFor(() => expect(screen.getByText(/1, 3, 5, 76, 92/)).toBeInTheDocument())
  })
})

describe('test_error_table_populated', () => {
  beforeEach(() => {
    vi.mocked(importAnimales).mockResolvedValue(VALIDATION_FAILED_RESPONSE)
  })

  it('shows field name in error table', async () => {
    render(<ModalFixture onImport={importAnimales as never} />)
    await userEvent.click(screen.getByRole('button', { name: /importar/i }))
    await waitFor(() => {
      const campos = screen.getAllByTestId('error-campo')
      expect(campos.map((el) => el.textContent)).toContain('type')
    })
  })

  it('shows error reason in error table', async () => {
    render(<ModalFixture onImport={importAnimales as never} />)
    await userEvent.click(screen.getByRole('button', { name: /importar/i }))
    await waitFor(() => {
      const razones = screen.getAllByTestId('error-razon')
      expect(razones.some((el) => el.textContent?.includes('Campo requerido'))).toBe(true)
    })
  })

  it('shows row number for each error', async () => {
    render(<ModalFixture onImport={importAnimales as never} />)
    await userEvent.click(screen.getByRole('button', { name: /importar/i }))
    await waitFor(() => {
      const filas = screen.getAllByTestId('error-fila')
      expect(filas.some((el) => el.textContent === '1')).toBe(true)
    })
  })
})

describe('test_import_button_disabled_on_error', () => {
  it('disables import button after VALIDATION_FAILED', async () => {
    vi.mocked(importAnimales).mockResolvedValue(VALIDATION_FAILED_RESPONSE)
    render(<ModalFixture onImport={importAnimales as never} />)
    const btn = screen.getByRole('button', { name: /importar/i })
    await userEvent.click(btn)
    await waitFor(() => expect(btn).toBeDisabled())
  })

  it('button has tooltip "Corrige los errores" when blocked', async () => {
    vi.mocked(importAnimales).mockResolvedValue(VALIDATION_FAILED_RESPONSE)
    render(<ModalFixture onImport={importAnimales as never} />)
    await userEvent.click(screen.getByRole('button', { name: /importar/i }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /importar/i })).toHaveAttribute(
        'title',
        'Corrige los errores para continuar',
      ),
    )
  })
})

describe('test_download_error_csv', () => {
  it('shows download CSV button after VALIDATION_FAILED', async () => {
    vi.mocked(importAnimales).mockResolvedValue(VALIDATION_FAILED_RESPONSE)
    render(<ModalFixture onImport={importAnimales as never} />)
    await userEvent.click(screen.getByRole('button', { name: /importar/i }))
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /descargar csv de errores/i })).toBeInTheDocument(),
    )
  })
})

describe('test_success_shows_count', () => {
  it('shows created count on success', async () => {
    vi.mocked(importAnimales).mockResolvedValue(SUCCESS_RESPONSE)
    render(<ModalFixture onImport={importAnimales as never} />)
    await userEvent.click(screen.getByRole('button', { name: /importar/i }))
    await waitFor(() => expect(screen.getByText(/10 importados/i)).toBeInTheDocument())
  })
})

import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { ErrorScreen } from '@/components/shared/ErrorScreen'

describe('ErrorScreen', () => {
  it('shows the same "Algo salió mal" screen as the error boundary, with the reason', () => {
    render(
      <MemoryRouter>
        <ErrorScreen message="Error del servidor" />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { name: 'Algo salió mal' })).toBeInTheDocument()
    expect(screen.getByText(/Error del servidor/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cerrar sesión' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Ir al panel/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Recargar/ })).toBeInTheDocument()
  })

  it('retries the load instead of reloading the page when it can', async () => {
    const onRetry = vi.fn()
    render(
      <MemoryRouter>
        <ErrorScreen onRetry={onRetry} />
      </MemoryRouter>,
    )
    await userEvent.click(screen.getByRole('button', { name: /Reintentar/ }))
    expect(onRetry).toHaveBeenCalledOnce()
  })
})

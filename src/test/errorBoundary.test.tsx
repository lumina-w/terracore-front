import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

const logoutUser = vi.hoisted(() => vi.fn().mockResolvedValue(undefined))
const pendingCount = vi.hoisted(() => vi.fn().mockResolvedValue(0))
vi.mock('@/services/auth', () => ({ logoutUser }))
vi.mock('@/lib/localData', () => ({ pendingCount }))
vi.mock('@/components/layout/useNavSession', () => ({
  logoutWarning: () => 'Aún tienes cambios sin sincronizar.',
}))

import { ErrorBoundary } from '@/components/shared/ErrorBoundary'

function Boom({ error }: { error: Error }): React.ReactNode {
  throw error
}

function renderWith(error: Error) {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  return render(
    <ErrorBoundary>
      <Boom error={error} />
    </ErrorBoundary>,
  )
}

describe('ErrorBoundary', () => {
  it('hides the technical error and links to support', () => {
    renderWith(new TypeError("Cannot read properties of undefined (reading 'name')"))
    expect(screen.getByText('Esta pantalla tuvo un error inesperado')).toBeInTheDocument()
    expect(screen.queryByText(/Cannot read properties/)).not.toBeInTheDocument()
    expect(screen.queryByText('Detalle del error')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Contacta a soporte de TerraCore' })).toHaveAttribute(
      'href',
      'https://www.terracoreapp.co/soporte/',
    )
  })

  it('explains a chunk that failed to load', () => {
    renderWith(new TypeError('Failed to fetch dynamically imported module: /assets/x.js'))
    expect(screen.getByText('No se pudo cargar esta pantalla')).toBeInTheDocument()
  })

  it('uses the primary, outline and danger buttons', () => {
    renderWith(new Error('x'))
    expect(screen.getByRole('button', { name: 'Recargar' }).className).toContain('bg-primary')
    expect(screen.getByRole('button', { name: 'Ir al panel' }).className).toContain('border-border')
    expect(screen.getByRole('button', { name: 'Cerrar sesión' }).className).toContain(
      'border-destructive',
    )
  })

  it('asks before signing out with unsynced changes', async () => {
    pendingCount.mockResolvedValueOnce(2)
    renderWith(new Error('x'))
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(screen.getByRole('alert')).toHaveTextContent('cambios sin sincronizar')
    expect(logoutUser).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }))
    expect(logoutUser).toHaveBeenCalled()
  })
})

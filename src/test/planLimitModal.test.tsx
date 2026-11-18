import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { PlanLimitModal } from '@/components/shared/PlanLimitModal'
import { nextPlanOf } from '@/lib/plan'

function renderModal(
  kind: 'facilities' | 'users',
  plan: string,
  onClose = vi.fn(),
  nextPlan?: string | null,
) {
  render(
    <MemoryRouter initialEntries={['/sedes']}>
      <Routes>
        <Route
          path="/sedes"
          element={<PlanLimitModal kind={kind} plan={plan} nextPlan={nextPlan} onClose={onClose} />}
        />
        <Route path="/suscripcion" element={<p>pagina suscripcion</p>} />
      </Routes>
    </MemoryRouter>,
  )
  return onClose
}

describe('nextPlanOf', () => {
  it('goes semilla -> profesional -> enterprise -> none', () => {
    expect(nextPlanOf('semilla')).toBe('PROFESIONAL')
    expect(nextPlanOf('PROFESIONAL')).toBe('ENTERPRISE')
    expect(nextPlanOf('enterprise')).toBeNull()
    expect(nextPlanOf(null)).toBeNull()
  })
})

describe('PlanLimitModal', () => {
  it('puts Cerrar on the left and Ver planes on the right', () => {
    renderModal('facilities', 'semilla')
    const names = screen.getAllByRole('button').map((b) => b.textContent?.trim())
    expect(names.indexOf('Cerrar')).toBeLessThan(names.indexOf('Ver planes'))
  })

  it('asks to upgrade to Profesional for more facilities and links to /suscripcion', async () => {
    const user = userEvent.setup()
    const onClose = renderModal('facilities', 'semilla')
    expect(
      screen.getByText('Mejorar a Profesional para poder añadir más sedes.'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Ver planes/ }))
    expect(onClose).toHaveBeenCalled()
    expect(screen.getByText('pagina suscripcion')).toBeInTheDocument()
  })

  it('asks to upgrade to Enterprise for more users on Profesional', () => {
    renderModal('users', 'profesional')
    expect(
      screen.getByText('Mejorar a Enterprise para poder añadir más usuarios.'),
    ).toBeInTheDocument()
  })

  it('uses the next_plan the backend sent instead of deriving it from the plan', () => {
    renderModal('users', 'semilla', vi.fn(), 'enterprise')
    expect(
      screen.getByText('Mejorar a Enterprise para poder añadir más usuarios.'),
    ).toBeInTheDocument()
  })

  it('has no upgrade when the backend says next_plan is null', () => {
    renderModal('facilities', 'profesional', vi.fn(), null)
    expect(screen.queryByRole('button', { name: /Ver planes/ })).toBeNull()
    expect(screen.getByText(/máximo de sedes/)).toBeInTheDocument()
  })

  it('has no upgrade button on Enterprise', () => {
    renderModal('users', 'enterprise')
    expect(screen.queryByRole('button', { name: /Ver planes/ })).toBeNull()
  })
})

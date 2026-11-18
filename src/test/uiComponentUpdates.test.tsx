import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { PageLoader } from '@/components/shared/PageLoader'
import { FormField } from '@/components/molecules/form-modal'
import { GlobalSearch } from '@/components/shared/GlobalSearch'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { LocationField } from '@/components/shared/LocationField'
import type { ModuleAccess } from '@/hooks/useModuleAccess'

vi.mock('@/hooks/useLocations', () => ({
  useLocations: () => ({
    locations: [
      { id: '1', facility: 'f-1', name: 'Potrero 1' },
      { id: '2', facility: 'f-1', name: 'Establo' },
    ],
    all: [],
    loading: false,
    ensure: vi.fn(async (_f: string, name: string) => name),
    rename: vi.fn(),
    remove: vi.fn(),
  }),
}))

describe('UI component updates', () => {
  it('renders PageLoader inline inside the right container without fixed fullscreen overlay', () => {
    const { container } = render(<PageLoader visible inline />)
    const loader = container.firstElementChild as HTMLElement
    expect(loader).toHaveClass('absolute', 'inset-0')
    expect(loader).not.toHaveClass('fixed')
  })

  it('shows red asterisk for required fields and (opcional) for optional FormFields', () => {
    render(
      <div>
        <FormField id="req" label="Nombre" required>
          <Input id="req" />
        </FormField>
        <FormField id="opt" label="Referencia">
          <Input id="opt" />
        </FormField>
        <Label htmlFor="direct" required>
          Directo
        </Label>
      </div>,
    )

    const reqLabel = screen.getByText('Nombre')
    const asterisk = reqLabel.querySelector('span')
    expect(asterisk).toHaveTextContent('*')
    expect(asterisk).toHaveClass('text-destructive')

    expect(screen.getByText('(opcional)')).toBeInTheDocument()

    const directAsterisk = screen.getByText('Directo').querySelector('span')
    expect(directAsterisk).toHaveClass('text-destructive')
  })

  it('shows search box and + button with facility tooltip above LocationField options list', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <LocationField id="loc" facility="f-1" value="" onChange={() => {}} />
      </MemoryRouter>,
    )

    await user.click(screen.getByRole('button', { name: /ubicación/i }))

    expect(screen.getByPlaceholderText('Buscar ubicación…')).toBeInTheDocument()
    const addButton = screen.getByRole('button', { name: 'Agregar ubicación' })
    expect(addButton).toBeInTheDocument()

    await user.hover(addButton)
    expect(
      await screen.findByText('La ubicación se agrega en la sede seleccionada'),
    ).toBeInTheDocument()
  })

  it('opens GlobalSearch with Ctrl+K, filters destinations, and indicates when nothing matches', async () => {
    const user = userEvent.setup()
    const access: ModuleAccess = {
      animals: true,
      crops: true,
      supplies: true,
      healthAnimals: true,
      production: true,
      dashboard: true,
      tools: false,
      finance: true,
      facilities: true,
      csvImport: true,
      csvExport: true,
      suppliers: false,
    }
    render(
      <MemoryRouter>
        <GlobalSearch moduleAccess={access} isAdmin={true} />
      </MemoryRouter>,
    )

    await user.keyboard('{Control>}k{/Control}')
    const searchInput = screen.getByPlaceholderText('Ir a un módulo, pestaña, sección o recurso…')
    expect(searchInput).toBeInTheDocument()
    expect(screen.getByText('Panel Central')).toBeInTheDocument()
    expect(screen.getByText('Notificaciones')).toBeInTheDocument()
    expect(screen.getByText('Cuenta y perfil')).toBeInTheDocument()
    expect(screen.queryByText('Finanzas > Ventas')).not.toBeInTheDocument()

    await user.type(searchInput, 'Finanzas > Ventas')
    expect(screen.getByText('Finanzas > Ventas')).toBeInTheDocument()

    await user.clear(searchInput)
    await user.type(searchInput, 'Movimientos')
    expect(screen.getByText('Insumos > Movimientos')).toBeInTheDocument()

    await user.clear(searchInput)
    await user.type(searchInput, 'modulo-inexistente-xyz')
    expect(screen.getByText('No existe "modulo-inexistente-xyz"')).toBeInTheDocument()
  })
})

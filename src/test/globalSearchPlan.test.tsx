import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { GlobalSearch } from '@/components/shared/GlobalSearch'
import type { ModuleAccess } from '@/hooks/useModuleAccess'

const status = vi.hoisted(() => ({ value: null as unknown }))
vi.mock('@/lib/statusCache', async (orig) => ({
  ...(await orig<typeof import('@/lib/statusCache')>()),
  readStatusCache: () => status.value,
}))

const access: ModuleAccess = {
  animals: true,
  crops: true,
  supplies: true,
  healthAnimals: true,
  production: true,
  dashboard: true,
  tools: true,
  finance: true,
  facilities: true,
  csvImport: true,
  csvExport: true,
  suppliers: true,
}

async function search(text: string) {
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <GlobalSearch moduleAccess={access} isAdmin={true} />
    </MemoryRouter>,
  )
  await user.keyboard('{Control>}k{/Control}')
  await user.type(screen.getByPlaceholderText('Ir a un módulo, pestaña, sección o recurso…'), text)
}

describe('GlobalSearch plan level', () => {
  beforeEach(() => {
    status.value = null
  })

  it('offers the Profesional finance tabs from the billing status `plan` field', async () => {
    status.value = { plan: 'PROFESIONAL' }
    await search('Compras')
    expect(screen.getByText('Finanzas > Compras')).toBeInTheDocument()
  })

  it('hides the Profesional finance tabs on Semilla', async () => {
    status.value = { plan: 'SEMILLA' }
    await search('Compras')
    expect(screen.queryByText('Finanzas > Compras')).not.toBeInTheDocument()
  })
})

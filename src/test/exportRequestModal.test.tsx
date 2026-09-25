import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/services/exportRequest', () => ({ requestExport: vi.fn() }))

import { ExportRequestModal } from '@/components/ExportRequestModal'

// backend/exports/views.py `_VALID_MODULES`: every module it accepts has a label.
describe('ExportRequestModal', () => {
  it.each([
    ['animales', 'Animales'],
    ['cultivos', 'Cultivos'],
    ['insumos', 'Insumos'],
    ['herramientas', 'Herramientas'],
    ['produccion', 'Producción'],
    ['salud', 'Salud animal'],
  ])('labels the %s module as %s', (module, label) => {
    render(<ExportRequestModal module={module} rowCount={3} onClose={() => {}} />)
    expect(screen.getByText(`${label} · 3 registros`)).toBeInTheDocument()
  })
})

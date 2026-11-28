import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

vi.mock('@/hooks/useModuleAccess', () => ({ useModuleAccess: () => ({ profitability: true }) }))

import { BatchDetailModal } from '@/features/produccion/BatchDetailModal'
import type { LoteProd } from '@/features/produccion/types'

const batch: LoteProd = {
  _uuid: 'b1',
  id: 'LCH-001',
  rama: 'pecuaria',
  fecha: '2026-05-03',
  nombre: 'Ordeño mañana',
  producto: 'Leche',
  productoNombre: 'Leche entera',
  ubicacion: '',
  facility: 'f1',
  cantidad: 200,
  unidad: 'L',
  suppliesUsed: [],
  responsable: 'u1',
  horas: null,
  costo: 0,
  notas: '',
  sale_price: null,
}

describe('BatchDetailModal Más acciones', () => {
  it('ends with Registrar salida as the primary, after Ajustar (secondary) and Anular (tertiary)', () => {
    const onExit = vi.fn()
    render(
      <MemoryRouter>
        <BatchDetailModal
          batch={batch}
          isOpen
          onClose={() => {}}
          available={120}
          stockLines={[]}
          onExit={onExit}
          onAdjust={() => {}}
          onVoid={() => {}}
        />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: /más acciones/i }))
    const items = screen.getAllByRole('menuitem')
    expect(items.map((i) => i.textContent?.trim())).toEqual([
      'Anular lote',
      'Ajustar stock',
      'Registrar salida',
    ])
    const [voidBtn, adjust, exit] = items
    expect(voidBtn.className).toContain('text-accent')
    expect(voidBtn.className).toContain('bg-transparent')
    expect(adjust.className).toContain('bg-accent')
    expect(exit.className).toContain('bg-primary')
    for (const item of items) expect(item.querySelector('svg')).not.toBeNull()
    fireEvent.click(exit)
    expect(onExit).toHaveBeenCalledWith(batch)
  })
})

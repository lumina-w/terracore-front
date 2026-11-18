import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ImportButton } from '@/components/shared/ImportButton'
import { ExportButton } from '@/components/shared/ExportButton'
import {
  exampleRowsForOperation,
  productLabelsForOperation,
  templateForOperation,
} from '@/features/produccion/produccionCsv'

describe('ImportButton / ExportButton', () => {
  it('always render a visible text label with the right arrow', () => {
    const { container } = render(
      <>
        <ImportButton />
        <ExportButton disabled />
      </>,
    )
    expect(screen.getByRole('button', { name: /Importar CSV/ })).toBeVisible()
    const exp = screen.getByRole('button', { name: /Exportar CSV/ })
    expect(exp).toBeDisabled()
    expect(container.querySelector('.lucide-file-up')).not.toBeNull()
    expect(container.querySelector('.lucide-arrow-up')).not.toBeNull()
  })

  it('fires onClick when enabled', async () => {
    const onClick = vi.fn()
    render(<ImportButton onClick={onClick} />)
    await userEvent.click(screen.getByRole('button', { name: /Importar CSV/ }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})

describe('produccion CSV spec by operation type', () => {
  it('ganadera lists only livestock products and examples', () => {
    const labels = productLabelsForOperation('ganadera')
    expect(labels).toContain('Leche')
    expect(labels).not.toContain('Café y cacao')
    expect(exampleRowsForOperation('ganadera')).toHaveLength(1)
    expect(templateForOperation('ganadera')).not.toContain('Café y cacao')
  })

  it('agricola lists only crop products and examples', () => {
    const labels = productLabelsForOperation('agricola')
    expect(labels).toContain('Café y cacao')
    expect(labels).not.toContain('Leche')
    expect(templateForOperation('agricola')).toContain('Café y cacao')
    expect(templateForOperation('agricola')).not.toContain('Leche')
  })

  it('mixta lists both', () => {
    const labels = productLabelsForOperation('mixta')
    expect(labels).toEqual(expect.arrayContaining(['Leche', 'Café y cacao']))
    expect(exampleRowsForOperation('mixta')).toHaveLength(2)
  })
})

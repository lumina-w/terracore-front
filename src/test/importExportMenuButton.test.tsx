import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ImportExportButton } from '@/components/shared/ImportExportButton'

describe('ImportExportButton', () => {
  it('opens a modal with Exportar CSV (secondary, left) and Importar CSV (primary, right) in a 2-col row', async () => {
    const onImport = vi.fn()
    const onExport = vi.fn()
    render(<ImportExportButton onImport={onImport} onExport={onExport} />)

    const trigger = screen.getByRole('button', { name: 'Importar/Exportar' })
    expect(trigger.className).toContain('bg-accent')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await userEvent.click(trigger)
    expect(screen.getByRole('dialog', { name: 'Importar o exportar' })).toBeInTheDocument()

    const importBtn = screen.getByRole('button', { name: 'Importar CSV' })
    const exportBtn = screen.getByRole('button', { name: 'Exportar CSV' })
    expect(screen.queryByText(/Excel/i)).not.toBeInTheDocument()
    expect(importBtn.parentElement?.className).toContain('grid-cols-2')
    expect(Array.from(importBtn.parentElement?.children ?? [])).toEqual([exportBtn, importBtn])
    expect(importBtn.className).toContain('bg-primary')
    expect(exportBtn.className).toContain('bg-accent')

    await userEvent.click(exportBtn)
    expect(onExport).toHaveBeenCalledOnce()
    expect(onImport).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('closes the modal when clicking Cerrar and keeps Exportar disabled when requested', async () => {
    render(<ImportExportButton onImport={() => {}} onExport={() => {}} exportDisabled />)
    await userEvent.click(screen.getByRole('button', { name: 'Importar/Exportar' }))
    expect(screen.getByRole('button', { name: 'Exportar CSV' })).toBeDisabled()

    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ImportExportButton } from '@/components/shared/ImportExportButton'

describe('ImportExportButton', () => {
  it('opens both actions in green outline and runs the one picked', async () => {
    const onImport = vi.fn()
    const onExport = vi.fn()
    render(<ImportExportButton onImport={onImport} onExport={onExport} />)

    const trigger = screen.getByRole('button', { name: 'Importar/Exportar' })
    expect(trigger.className).toContain('bg-accent')
    expect(screen.queryByRole('button', { name: /Exportar CSV/ })).not.toBeInTheDocument()

    await userEvent.click(trigger)
    const exportBtn = screen.getByRole('button', { name: /Exportar CSV/ })
    expect(exportBtn.className).toContain('border-primary')
    expect(screen.getByRole('button', { name: /Importar CSV/ }).className).toContain('text-primary')

    await userEvent.click(exportBtn)
    expect(onExport).toHaveBeenCalledOnce()
    expect(onImport).not.toHaveBeenCalled()
  })

  it('keeps Exportar disabled when there is nothing to export', async () => {
    render(<ImportExportButton onImport={() => {}} onExport={() => {}} exportDisabled />)
    await userEvent.click(screen.getByRole('button', { name: 'Importar/Exportar' }))
    expect(screen.getByRole('button', { name: /Exportar CSV/ })).toBeDisabled()
  })
})

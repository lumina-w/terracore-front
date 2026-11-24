import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { InstallAppButton } from '@/components/shared/InstallAppButton'

const originalMatchMedia = window.matchMedia

afterEach(() => {
  vi.restoreAllMocks()
  Object.defineProperty(window, 'matchMedia', { value: originalMatchMedia, configurable: true })
})

describe('InstallAppButton', () => {
  it('shows only after the browser offers installation and opens its prompt', async () => {
    Object.defineProperty(window, 'matchMedia', {
      value: vi.fn(() => ({ matches: false })),
      configurable: true,
    })
    const prompt = vi.fn().mockResolvedValue(undefined)
    render(<InstallAppButton />)

    const installButton = screen.getByRole('button', { name: 'Descargar TerraCore' })
    expect(installButton).toBeInTheDocument()
    fireEvent.click(installButton)
    expect(screen.getByRole('dialog', { name: 'Instalar TerraCore' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }))

    const event = new Event('beforeinstallprompt', { cancelable: true })
    Object.assign(event, { prompt })
    fireEvent(window, event)

    const button = await screen.findByRole('button', { name: 'Descargar TerraCore' })
    expect(event.defaultPrevented).toBe(true)
    fireEvent.click(button)
    await waitFor(() => expect(prompt).toHaveBeenCalledOnce())
    fireEvent(window, new Event('appinstalled'))
    expect(screen.queryByRole('button', { name: 'Descargar TerraCore' })).not.toBeInTheDocument()
  })

  it('does not show in the installed standalone app', () => {
    Object.defineProperty(window, 'matchMedia', {
      value: vi.fn(() => ({ matches: true })),
      configurable: true,
    })
    render(<InstallAppButton />)
    fireEvent(window, new Event('beforeinstallprompt', { cancelable: true }))

    expect(screen.queryByRole('button', { name: 'Descargar TerraCore' })).not.toBeInTheDocument()
  })
})

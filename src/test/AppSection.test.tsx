import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppSection } from '@/components/shared/AppSection'

const originalMatchMedia = window.matchMedia

function standalone(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    value: vi.fn(() => ({ matches })),
    configurable: true,
  })
}

afterEach(() => {
  vi.restoreAllMocks()
  Object.defineProperty(window, 'matchMedia', { value: originalMatchMedia, configurable: true })
})

describe('AppSection', () => {
  it('shows the version injected from package.json', () => {
    standalone(false)
    render(<AppSection />)
    expect(__APP_VERSION__).toMatch(/^\d+\.\d+\.\d+$/)
    expect(screen.getByText(`${__APP_VERSION__} · MVP`)).toBeInTheDocument()
  })

  it('explains manual install without a prompt, then opens the native one once offered', async () => {
    standalone(false)
    render(<AppSection />)

    fireEvent.click(screen.getByRole('button', { name: 'Instalar' }))
    expect(await screen.findByRole('dialog', { name: 'Instalar TerraCore' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Entendido' }))

    const prompt = vi.fn().mockResolvedValue(undefined)
    const event = new Event('beforeinstallprompt', { cancelable: true })
    Object.assign(event, { prompt })
    fireEvent(window, event)
    expect(event.defaultPrevented).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Instalar' }))
    await waitFor(() => expect(prompt).toHaveBeenCalledOnce())
    expect(screen.queryByRole('dialog', { name: 'Instalar TerraCore' })).not.toBeInTheDocument()

    fireEvent(window, new Event('appinstalled'))
    expect(await screen.findByRole('button', { name: 'Instalada' })).toBeDisabled()
  })

  it('shows the action disabled in the installed standalone app', () => {
    standalone(true)
    render(<AppSection />)
    expect(screen.getByRole('button', { name: 'Instalada' })).toBeDisabled()
  })
})

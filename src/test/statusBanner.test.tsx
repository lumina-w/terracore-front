import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { StatusBanner } from '@/components/ui/status-banner'

describe('StatusBanner', () => {
  it('renders its message, an in-app link and an outside link', () => {
    render(
      <MemoryRouter>
        <StatusBanner
          tone="danger"
          icon="credit-card"
          actions={[
            { label: 'Actualizar tarjeta', to: '/suscripcion' },
            { label: 'Ver planes', href: 'https://terracoreapp.co/#precios' },
          ]}
        >
          Tu último cobro falló.
        </StatusBanner>
      </MemoryRouter>,
    )

    expect(screen.getByRole('status')).toHaveTextContent('Tu último cobro falló.')
    expect(screen.getByRole('link', { name: 'Actualizar tarjeta' })).toHaveAttribute(
      'href',
      '/suscripcion',
    )
    const outside = screen.getByRole('link', { name: 'Ver planes' })
    expect(outside).toHaveAttribute('target', '_blank')
    expect(outside).toHaveAttribute('rel', 'noopener noreferrer')
    expect(screen.queryByRole('button', { name: 'Cerrar' })).toBeNull()
  })

  it('shows the close button only with onDismiss', async () => {
    const onDismiss = vi.fn()
    render(
      <StatusBanner tone="brand" icon="clock" onDismiss={onDismiss}>
        Aviso
      </StatusBanner>,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(onDismiss).toHaveBeenCalledOnce()
  })
})

// The account-wide strips under the header must all come from StatusBanner, so a
// hand-made one (its own colors, its own link) cannot creep back into the layout.
const BANNER_SOURCES = import.meta.glob(
  [
    '/src/components/layout/AppLayout.tsx',
    '/src/components/billing/AccountBanner.tsx',
    '/src/components/shared/OfflineBanner.tsx',
  ],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>

describe('banners in the app layout', () => {
  it('has no hand-made strip left', () => {
    expect(Object.keys(BANNER_SOURCES)).toHaveLength(3)
    for (const [file, source] of Object.entries(BANNER_SOURCES)) {
      expect(source, file).not.toMatch(/border-b[^"']*px-4 py-2/)
      expect(source, file).not.toMatch(/bg-(red|blue)-50/)
    }
  })

  it('puts the connection strip under the header, next to the account one', () => {
    const layout = BANNER_SOURCES['/src/components/layout/AppLayout.tsx']
    const headerEnd = layout.indexOf('</header>')
    const offline = layout.indexOf('<OfflineBanner />')
    expect(headerEnd).toBeGreaterThan(-1)
    expect(offline).toBeGreaterThan(headerEnd)
    expect(offline).toBeLessThan(layout.indexOf('<AccountBanner'))
  })
})

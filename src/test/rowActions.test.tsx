import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { ActionsCell, RowActions } from '@/components/shared/DataTable'

describe('RowActions', () => {
  it('renders a single module-specific action inline in amber, then edit in green, then delete in red', () => {
    const onExit = vi.fn()
    const onEdit = vi.fn()
    const onDelete = vi.fn()

    render(
      <table>
        <tbody>
          <tr>
            <ActionsCell>
              <RowActions
                extra={[
                  {
                    key: 'exit',
                    icon: 'log-out',
                    label: 'Dar de baja a Torito',
                    title: 'Dar de baja',
                    onClick: onExit,
                  },
                ]}
                edit={{ label: 'Editar Torito', onClick: onEdit }}
                remove={{ label: 'Eliminar Torito', onClick: onDelete }}
              />
            </ActionsCell>
          </tr>
        </tbody>
      </table>,
    )

    const buttons = screen.getAllByRole('button')
    expect(buttons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Dar de baja a Torito',
      'Editar Torito',
      'Eliminar Torito',
    ])

    expect(buttons[0].className).toContain('text-accent')
    expect(buttons[1].className).toContain('text-primary')
    expect(buttons[2].className).toContain('text-destructive-900')
    // Uses design-system Tooltip instead of native title attribute
    expect(buttons[0].getAttribute('title')).toBeNull()

    fireEvent.click(buttons[0])
    fireEvent.click(buttons[1])
    fireEvent.click(buttons[2])
    expect(onExit).toHaveBeenCalledTimes(1)
    expect(onEdit).toHaveBeenCalledTimes(1)
    expect(onDelete).toHaveBeenCalledTimes(1)
  })

  it('opens a single-row modal ordered tertiary -> secondary -> primary (right-to-left: primary, secondary, tertiary)', () => {
    const onSell = vi.fn()
    const onAdjust = vi.fn()
    const onHistory = vi.fn()
    const onEdit = vi.fn()
    const onDelete = vi.fn()

    render(
      <table>
        <tbody>
          <tr>
            <ActionsCell>
              <RowActions
                extra={[
                  {
                    key: 'stock',
                    icon: 'arrow-up-down',
                    variant: 'primary',
                    label: 'Ajustar stock',
                    onClick: onAdjust,
                  },
                  {
                    key: 'sell',
                    icon: 'hand-coins',
                    variant: 'secondary',
                    label: 'Vender Urea',
                    title: 'Registrar venta',
                    onClick: onSell,
                  },
                  {
                    key: 'history',
                    icon: 'history',
                    variant: 'tertiary',
                    label: 'Historial de stock',
                    onClick: onHistory,
                  },
                ]}
                edit={{ label: 'Editar Urea', onClick: onEdit }}
                remove={{ label: 'Eliminar Urea', onClick: onDelete }}
              />
            </ActionsCell>
          </tr>
        </tbody>
      </table>,
    )

    const inlineButtons = screen.getAllByRole('button')
    expect(inlineButtons.map((b) => b.getAttribute('aria-label'))).toEqual([
      'Más acciones',
      'Editar Urea',
      'Eliminar Urea',
    ])

    expect(inlineButtons[0]).toHaveAttribute('aria-haspopup', 'dialog')
    expect(inlineButtons[0].className).toContain('text-accent')
    expect(inlineButtons[1].className).toContain('text-primary')
    expect(inlineButtons[2].className).toContain('text-destructive-900')

    fireEvent.click(inlineButtons[0])

    const dialog = screen.getByRole('dialog', { name: 'Más acciones' })
    const modalButtons = within(dialog).getAllByRole('button')
    // Left-to-right: tertiary -> secondary -> primary (right-to-left: primary, secondary, tertiary)
    expect(modalButtons.map((el) => el.textContent?.trim())).toEqual([
      'Historial de stock',
      'Registrar venta',
      'Ajustar stock',
    ])
    expect(modalButtons[0].className).toContain('text-accent')
    expect(modalButtons[1].className).toContain('bg-accent')
    expect(modalButtons[2].className).toContain('bg-primary')

    fireEvent.click(modalButtons[1])
    expect(onSell).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('promotes the second action to secondary (orange with white text) when there are only 2 actions', () => {
    render(
      <RowActions
        extra={[
          {
            key: 'birth',
            icon: 'paw-print',
            variant: 'tertiary',
            label: 'Registrar cría',
            onClick: vi.fn(),
          },
          {
            key: 'exit',
            icon: 'log-out',
            variant: 'primary',
            label: 'Dar de baja',
            onClick: vi.fn(),
          },
        ]}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Más acciones' }))
    const dialog = screen.getByRole('dialog', { name: 'Más acciones' })
    const modalButtons = within(dialog).getAllByRole('button')
    expect(modalButtons.map((el) => el.textContent?.trim())).toEqual([
      'Registrar cría',
      'Dar de baja',
    ])
    // 2nd from right is secondary (orange bg, white text), rightmost is primary (green bg, white text)
    expect(modalButtons[0].className).toContain('bg-accent')
    expect(modalButtons[0].className).toContain('text-white')
    expect(modalButtons[1].className).toContain('bg-primary')
    expect(modalButtons[1].className).toContain('text-white')
  })

  it('supports disabled and loading states on inline actions', () => {
    const onInvert = vi.fn()
    const onDelete = vi.fn()

    render(
      <RowActions
        extra={[
          {
            key: 'invert',
            icon: 'arrow-left-right',
            label: 'Invertir movimiento',
            disabled: true,
            disabledTip: 'Ventana cerrada',
            onClick: onInvert,
          },
        ]}
        remove={{
          label: 'Eliminar movimiento',
          loading: true,
          onClick: onDelete,
        }}
      />,
    )

    const invertBtn = screen.getByRole('button', { name: 'Invertir movimiento' })
    const deleteBtn = screen.getByRole('button', { name: 'Eliminar movimiento' })

    expect(invertBtn).toBeDisabled()
    expect(deleteBtn).toBeDisabled()
  })
})

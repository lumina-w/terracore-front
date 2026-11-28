import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Chip, ChipGroup } from '@/components/ui/chip'

// The filter dropdown of a list is named after the chip column it filters and
// opens on Todos, then the options of that column.
describe('ChipGroup', () => {
  it('shows the column name on the trigger and lists Todos first', async () => {
    const user = userEvent.setup()
    render(
      <ChipGroup label="Salud" all={{ active: true, count: 3, onClick: vi.fn() }}>
        <Chip count={2} onClick={vi.fn()}>
          Saludable
        </Chip>
        <Chip count={1} onClick={vi.fn()}>
          Enfermo
        </Chip>
      </ChipGroup>,
    )
    const trigger = screen.getByRole('button', { name: 'Salud' })
    expect(trigger).toHaveTextContent('Salud')
    expect(screen.queryByText('Filtros')).toBeNull()
    await user.click(trigger)
    const options = within(screen.getByRole('listbox', { name: 'Salud' }))
      .getAllByRole('button')
      .map((o) => o.textContent?.replace(/\d+$/, '').trim())
    expect(options).toEqual(['Todos', 'Saludable', 'Enfermo'])
  })
})

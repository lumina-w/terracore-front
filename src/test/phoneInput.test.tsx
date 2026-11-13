import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import { PhoneInput } from '@/components/ui/phone-input'
import { InfoTip } from '@/components/ui/info-tip'

function Harness({ initial = '', onValue }: { initial?: string; onValue?: (v: string) => void }) {
  const [v, setV] = useState(initial)
  return (
    <PhoneInput
      value={v}
      onChange={(x) => {
        setV(x)
        onValue?.(x)
      }}
    />
  )
}

describe('PhoneInput', () => {
  it('starts on Colombia (+57) and writes the number as +57 <number>', async () => {
    let last = ''
    render(<Harness onValue={(v) => (last = v)} />)
    expect(screen.getByRole('button', { name: /Colombia \+57/ })).toBeInTheDocument()
    await userEvent.type(screen.getByRole('textbox'), '300 123 4567')
    expect(last).toBe('+57 3001234567')
  })

  it('searches a country, picks it and keeps the number', async () => {
    let last = ''
    render(<Harness initial="+57 3001234567" onValue={(v) => (last = v)} />)
    await userEvent.click(screen.getByRole('button', { name: /Código de país/ }))
    await userEvent.type(screen.getByLabelText('Buscar país o código'), 'mex')
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(1)
    await userEvent.click(within(options[0]).getByText('México'))
    expect(last).toBe('+52 3001234567')
    expect(screen.getByRole('button', { name: /México \+52/ })).toBeInTheDocument()
  })

  it('shows the country as text only, with no flag', async () => {
    render(<Harness />)
    const trigger = screen.getByRole('button', { name: /Código de país/ })
    expect(trigger).toHaveTextContent('+57')
    expect(trigger.querySelectorAll('svg')).toHaveLength(1)
    await userEvent.click(trigger)
    // The first option is the chosen country, whose only icon is the check mark.
    const other = screen.getAllByRole('option')[1]
    expect(other).toHaveTextContent('+')
    expect(other.querySelector('svg')).toBeNull()
    expect(other.textContent).not.toMatch(/\p{Regional_Indicator}/u)
  })

  it('keeps the chosen country while the number is still empty', async () => {
    render(<Harness />)
    await userEvent.click(screen.getByRole('button', { name: /Código de país/ }))
    await userEvent.type(screen.getByLabelText('Buscar país o código'), '+51')
    await userEvent.click(screen.getByRole('option', { name: /Perú/ }))
    expect(screen.getByRole('button', { name: /Perú \+51/ })).toBeInTheDocument()
  })

  it('limits the digits to what the country takes and drops letters', async () => {
    let last = ''
    render(<Harness initial="+52 5512345678" onValue={(v) => (last = v)} />)
    const input = screen.getByRole('textbox')
    await userEvent.type(input, '99abc')
    expect(last).toBe('+52 5512345678')
  })

  it('shows an old number without dial code and does not rewrite it until edited', () => {
    let called = false
    render(<Harness initial="300 000 0000" onValue={() => (called = true)} />)
    expect(screen.getByRole('textbox')).toHaveValue('3000000000')
    expect(screen.getByRole('button', { name: /Colombia \+57/ })).toBeInTheDocument()
    expect(called).toBe(false)
  })

  it('accepts a full number pasted with its plus', async () => {
    let last = ''
    render(<Harness onValue={(v) => (last = v)} />)
    const input = screen.getByRole('textbox')
    await userEvent.click(input)
    await userEvent.paste('+51 912345678')
    expect(last).toBe('+51 912345678')
  })
})

describe('InfoTip', () => {
  it('opens on click, ties the text to the button and closes on Escape', async () => {
    render(<InfoTip label="Código de licencia">Texto de ayuda</InfoTip>)
    const button = screen.getByRole('button', { name: 'Más información: Código de licencia' })
    expect(screen.queryByRole('tooltip')).toBeNull()

    await userEvent.click(button)
    const tip = screen.getByRole('tooltip')
    expect(tip).toHaveTextContent('Texto de ayuda')
    expect(button).toHaveAttribute('aria-describedby', tip.id)

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('opens on keyboard focus and closes when focus leaves', async () => {
    render(
      <>
        <InfoTip label="Ayuda">Texto</InfoTip>
        <button>otro</button>
      </>,
    )
    await userEvent.tab()
    expect(screen.getByRole('tooltip')).toBeInTheDocument()
    await userEvent.tab()
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('closes with a second tap and with a tap outside', async () => {
    render(
      <>
        <InfoTip label="Ayuda">Texto</InfoTip>
        <p>fuera</p>
      </>,
    )
    const button = screen.getByRole('button', { name: /Más información/ })
    // A touch screen has no hover: the tap alone opens and the second tap closes.
    fireEvent.click(button)
    expect(screen.getByRole('tooltip')).toBeInTheDocument()
    fireEvent.click(button)
    expect(screen.queryByRole('tooltip')).toBeNull()

    fireEvent.click(button)
    expect(screen.getByRole('tooltip')).toBeInTheDocument()
    await userEvent.click(screen.getByText('fuera'))
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
})

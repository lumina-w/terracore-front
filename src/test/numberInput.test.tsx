import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NumberInput, NumberValueInput } from '@/components/ui/number-input'

function Harness({ initial = '', decimals }: { initial?: string; decimals?: number }) {
  const [v, setV] = useState(initial)
  return (
    <>
      <NumberInput aria-label="n" value={v} onValueChange={setV} decimals={decimals} />
      <output data-testid="clean">{v}</output>
    </>
  )
}

describe('NumberInput', () => {
  it('shows thousands separators while typing and hands out the clean value', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const input = screen.getByLabelText('n') as HTMLInputElement
    await user.type(input, '100000')
    expect(input.value).toBe('100.000')
    expect(screen.getByTestId('clean').textContent).toBe('100000')
  })

  it('uses a comma for decimals and caps them at two', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const input = screen.getByLabelText('n') as HTMLInputElement
    await user.type(input, '1500,789')
    expect(input.value).toBe('1.500,78')
    expect(screen.getByTestId('clean').textContent).toBe('1500.78')
  })

  it('ignores letters and, in integer mode, the comma', async () => {
    const user = userEvent.setup()
    render(<Harness decimals={0} />)
    const input = screen.getByLabelText('n') as HTMLInputElement
    await user.type(input, '12a,3')
    expect(input.value).toBe('123')
  })

  it('shows a stored value formatted', () => {
    render(<Harness initial="2500000" />)
    expect((screen.getByLabelText('n') as HTMLInputElement).value).toBe('2.500.000')
  })

  it('keeps editing in the middle of the number', async () => {
    const user = userEvent.setup()
    render(<Harness initial="1000" />)
    const input = screen.getByLabelText('n') as HTMLInputElement
    input.focus()
    input.setSelectionRange(1, 1)
    await user.keyboard('5')
    expect(screen.getByTestId('clean').textContent).toBe('15000')
    expect(input.value).toBe('15.000')
    expect(input.selectionStart).toBe(2)
  })
})

describe('NumberValueInput', () => {
  it('emits numbers and survives a trailing comma', async () => {
    const user = userEvent.setup()
    let last: number | null = null
    function H() {
      const [n, setN] = useState<number | null>(null)
      return (
        <NumberValueInput
          aria-label="v"
          value={n}
          onValueChange={(x) => {
            last = x
            setN(x)
          }}
        />
      )
    }
    render(<H />)
    const input = screen.getByLabelText('v') as HTMLInputElement
    await user.type(input, '1,')
    expect(input.value).toBe('1,')
    await user.type(input, '5')
    expect(input.value).toBe('1,5')
    expect(last).toBe(1.5)
  })
})

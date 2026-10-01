import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

import { filteredInput, filterPersonName } from '@/lib/textRules'

function Field() {
  const [v, setV] = useState('')
  return <input aria-label="nombre" value={v} {...filteredInput(filterPersonName, setV)} />
}

/** Types into the input the way the browser does: set the value, then fire a native `input` event. */
function browserInput(el: HTMLInputElement, value: string, composing: boolean) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  setter.call(el, value)
  el.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: composing }))
}

describe('filteredInput with dead keys and IME', () => {
  it('does not cancel an accent while it is still being composed', () => {
    render(<Field />)
    const input = screen.getByLabelText('nombre') as HTMLInputElement

    // The dead key leaves a lone accent in the field until the vowel arrives.
    browserInput(input, 'Jos´', true)
    expect(input.value).toBe('Jos´')

    // The composition ends with the composed letter.
    browserInput(input, 'José', true)
    fireEvent.compositionEnd(input)
    expect(input.value).toBe('José')
  })

  it('filters again once the composition ends', () => {
    render(<Field />)
    const input = screen.getByLabelText('nombre') as HTMLInputElement
    browserInput(input, 'Ana<', true)
    fireEvent.compositionEnd(input)
    expect(input.value).toBe('Ana')
  })

  it('filters a plain keystroke at once', () => {
    render(<Field />)
    const input = screen.getByLabelText('nombre') as HTMLInputElement
    browserInput(input, 'Ana$', false)
    expect(input.value).toBe('Ana')
  })
})

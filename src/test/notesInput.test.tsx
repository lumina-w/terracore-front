import { describe, it, expect } from 'vitest'
import { render, fireEvent } from '@testing-library/react'
import { NotesField, NotesInput } from '@/components/molecules/form-modal'
import { inputCls } from '@/features/finance/ui'

function mockScrollHeight(el: HTMLTextAreaElement, height: number) {
  Object.defineProperty(el, 'scrollHeight', {
    configurable: true,
    get: () => height,
  })
}

describe('NotesInput', () => {
  it('starts with single-row standard input height classes even when rows or inputCls are passed', () => {
    const { getByRole } = render(
      <NotesInput aria-label="Notas" rows={3} className={inputCls} value="" onChange={() => {}} />,
    )
    const textarea = getByRole('textbox') as HTMLTextAreaElement
    expect(textarea).toHaveAttribute('rows', '1')
    expect(textarea).toHaveClass(
      'h-auto',
      'max-md:h-auto',
      'min-h-10',
      'max-md:min-h-12',
      'resize-none',
      'overflow-hidden',
      'field-sizing-content',
    )
    expect(textarea).not.toHaveClass('h-10', 'max-md:h-12')
    expect(textarea.style.height).toBe('')
  })

  it('grows vertically when text is longer and resets when cleared', () => {
    const { getByRole, rerender } = render(
      <NotesInput aria-label="Notas" value="" onChange={() => {}} />,
    )
    const textarea = getByRole('textbox') as HTMLTextAreaElement
    mockScrollHeight(textarea, 96)

    rerender(
      <NotesInput
        aria-label="Notas"
        value="Texto suficientemente largo para envolver en varias líneas dentro del campo de notas"
        onChange={() => {}}
      />,
    )
    expect(textarea.style.height).toBe('96px')

    rerender(<NotesInput aria-label="Notas" value="" onChange={() => {}} />)
    expect(textarea.style.height).toBe('')
  })

  it('grows on uncontrolled input events', () => {
    const { getByRole } = render(<NotesInput aria-label="Notas" defaultValue="" />)
    const textarea = getByRole('textbox') as HTMLTextAreaElement
    mockScrollHeight(textarea, 84)

    fireEvent.input(textarea, {
      target: { value: 'Línea 1\nLínea 2\nLínea 3' },
    })
    expect(textarea.style.height).toBe('84px')
  })

  it('NotesField renders NotesInput with label and counter', () => {
    const { getByRole, getByText } = render(
      <NotesField id="test-notes" value="Hola" onChange={() => {}} maxLength={500} />,
    )
    const textarea = getByRole('textbox')
    expect(textarea).toHaveAttribute('rows', '1')
    expect(textarea).toHaveClass('min-h-10', 'h-auto')
    expect(getByText('4/500')).toBeInTheDocument()
  })
})

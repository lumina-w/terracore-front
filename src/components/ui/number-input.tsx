import React from 'react'
import { Input, type InputProps } from '@/components/ui/input'
import {
  caretForSignificant,
  cleanFromNumber,
  cleanNumberPaste,
  cleanNumberTyping,
  formatNumberDisplay,
  numberFromClean,
  significantBefore,
  type NumberFormatOptions,
} from '@/lib/numberFormat'

export type NumberInputProps = Omit<InputProps, 'value' | 'onChange' | 'type' | 'inputMode'> &
  NumberFormatOptions & {
    /** Clean value: digits with a point as decimal separator (`"1500.5"`). */
    value: string
    onValueChange: (clean: string) => void
    /** Render a bare `<input>` (filters, tables) instead of the styled `Input`. */
    bare?: boolean
  }

/**
 * Text field for quantities, prices, weights and the like. Shows es-CO grouping
 * while typing (`100000` -> `100.000`, comma for decimals) and hands the clean
 * value (`"100000"`, `"1500.5"`) to the caller. Not for codes, phones, NIT,
 * years or document numbers.
 */
export const NumberInput = React.forwardRef<HTMLInputElement, NumberInputProps>(
  function NumberInput(
    { value, onValueChange, decimals = 2, allowNegative = false, bare, className, ...props },
    ref,
  ) {
    const innerRef = React.useRef<HTMLInputElement | null>(null)
    const caretRef = React.useRef<number | null>(null)
    const opts = React.useMemo(() => ({ decimals, allowNegative }), [decimals, allowNegative])
    const display = formatNumberDisplay(value)

    const setRefs = (el: HTMLInputElement | null) => {
      innerRef.current = el
      if (typeof ref === 'function') ref(el)
      else if (ref) (ref as React.MutableRefObject<HTMLInputElement | null>).current = el
    }

    React.useLayoutEffect(() => {
      const el = innerRef.current
      if (el && caretRef.current !== null && document.activeElement === el) {
        const pos = caretForSignificant(display, caretRef.current)
        el.setSelectionRange(pos, pos)
      }
      caretRef.current = null
    }, [display])

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const el = e.target
      const typed = el.value
      const clean = cleanNumberTyping(typed, opts)
      caretRef.current = significantBefore(typed, el.selectionStart ?? typed.length)
      if (clean === value) {
        // Rejected keystroke (letter, extra decimal): put the field back.
        el.value = display
        const pos = caretForSignificant(display, caretRef.current)
        el.setSelectionRange(pos, pos)
        caretRef.current = null
        return
      }
      onValueChange(clean)
    }

    const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
      const text = e.clipboardData.getData('text')
      if (!text) return
      e.preventDefault()
      const el = e.currentTarget
      const start = el.selectionStart ?? 0
      const end = el.selectionEnd ?? start
      const pasted = cleanNumberPaste(text, opts)
      const clean = cleanNumberTyping(
        el.value.slice(0, start) + formatNumberDisplay(pasted) + el.value.slice(end),
        opts,
      )
      caretRef.current = significantBefore(el.value.slice(0, start), start) + pasted.length
      onValueChange(clean)
    }

    const common = {
      type: 'text' as const,
      inputMode: (decimals > 0 ? 'decimal' : 'numeric') as 'decimal' | 'numeric',
      autoComplete: 'off',
      value: display,
      onChange: handleChange,
      onPaste: handlePaste,
    }

    if (bare) {
      const {
        size: _size,
        invalid: _invalid,
        iconLeft: _l,
        iconRight: _r,
        prefix: _p,
        suffix: _s,
        ...rest
      } = props
      void [_size, _invalid, _l, _r, _p, _s]
      return <input ref={setRefs} className={className} {...rest} {...common} />
    }
    return <Input ref={setRefs} className={className} {...props} {...common} />
  },
)

export type NumberValueInputProps = Omit<NumberInputProps, 'value' | 'onValueChange'> & {
  value: number | null | undefined
  onValueChange: (n: number | null) => void
}

/**
 * `NumberInput` for state held as a number. Keeps the typed text locally so a
 * trailing comma or zero (`1,` / `1,50`) survives the round trip, and re-syncs
 * when the number is changed from outside.
 */
export function NumberValueInput({ value, onValueChange, ...props }: NumberValueInputProps) {
  const [text, setText] = React.useState(() => cleanFromNumber(value))
  React.useEffect(() => {
    setText((cur) => (numberFromClean(cur) === (value ?? null) ? cur : cleanFromNumber(value)))
  }, [value])
  return (
    <NumberInput
      {...props}
      value={text}
      onValueChange={(clean) => {
        setText(clean)
        onValueChange(numberFromClean(clean))
      }}
    />
  )
}

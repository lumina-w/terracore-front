import React from 'react'

// Open modals, innermost last: Escape closes only the one on top, not the form
// under its confirmation.
const stack: symbol[] = []

/**
 * Closes the open modal with Escape. Modals have no top-right X: they close
 * with a text button in the footer (Cerrar or Cancelar), the
 * backdrop, or this key.
 */
export function useEscapeToClose(onClose: (() => void) | undefined, enabled = true) {
  const ref = React.useRef(onClose)
  React.useEffect(() => {
    ref.current = onClose
  })
  React.useEffect(() => {
    if (!enabled) return
    const id = Symbol('modal')
    stack.push(id)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stack[stack.length - 1] === id) ref.current?.()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      stack.splice(stack.indexOf(id), 1)
    }
  }, [enabled])
}

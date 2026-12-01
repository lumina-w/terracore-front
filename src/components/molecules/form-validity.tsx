import React from 'react'
import { cn } from '@/lib/utils'

type FormValidityContextValue = {
  valid: boolean
  report: (id: string, valid: boolean | null) => void
}

const FormValidityContext = React.createContext<FormValidityContextValue | null>(null)

export function FormValidityProvider({ children }: { children: React.ReactNode }) {
  const [fields, setFields] = React.useState<Record<string, boolean>>({})
  const report = React.useCallback((id: string, valid: boolean | null) => {
    setFields((current) => {
      if (valid === null) {
        if (!(id in current)) return current
        const next = { ...current }
        delete next[id]
        return next
      }
      if (current[id] === valid) return current
      return { ...current, [id]: valid }
    })
  }, [])

  return (
    <FormValidityContext.Provider value={{ valid: Object.values(fields).every(Boolean), report }}>
      {children}
    </FormValidityContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useFormValidity() {
  return React.useContext(FormValidityContext)?.valid
}

function isFilled(value: unknown): boolean {
  if (value === null || value === undefined) return false
  if (typeof value === 'string') return value.trim().length > 0
  if (Array.isArray(value)) return value.length > 0
  if (typeof value === 'number') return Number.isFinite(value)
  return true
}

/** Reads a controlled form value from a field's child control. */
// eslint-disable-next-line react-refresh/only-export-components
export function controlledFieldIsFilled(children: React.ReactNode): boolean | undefined {
  let found = false
  let filled = true
  const visit = (node: React.ReactNode) => {
    React.Children.forEach(node, (child) => {
      if (!React.isValidElement(child)) return
      const props = child.props as Record<string, unknown>
      if ('type' in props && 'number' in props && 'onNumber' in props) {
        found = true
        filled = filled && isFilled(props.type) && isFilled(props.number)
      } else if ('value' in props) {
        found = true
        filled = filled && isFilled(props.value)
      } else if ('values' in props) {
        found = true
        filled = filled && isFilled(props.values)
      } else if ('checked' in props) {
        found = true
      }
      if (
        !found ||
        !(
          'value' in props ||
          'values' in props ||
          'checked' in props ||
          ('type' in props && 'number' in props && 'onNumber' in props)
        )
      ) {
        visit(props.children as React.ReactNode)
      }
    })
  }
  visit(children)
  return found ? filled : undefined
}

// eslint-disable-next-line react-refresh/only-export-components
export function useReportRequiredField(id: string, required: boolean, filled?: boolean) {
  const report = React.useContext(FormValidityContext)?.report
  React.useEffect(() => {
    if (!report) return
    report(id, required && filled !== undefined ? filled : null)
    return () => report(id, null)
  }, [report, id, required, filled])
}

const NATIVE_INVALID_CLS =
  'border-destructive shadow-[0_0_0_3px_var(--color-ring-error)] focus:ring-ring-error'

/**
 * Highlights an unfilled required control in red (error style) without adding any
 * text message underneath it. Skips disabled and read-only controls.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function withInvalidControl(node: React.ReactNode, invalid: boolean): React.ReactNode {
  if (!invalid) return node
  const apply = (child: React.ReactNode): React.ReactNode => {
    if (Array.isArray(child)) return child.map(apply)
    if (!React.isValidElement(child)) return child
    const props = child.props as Record<string, unknown>
    if (props.disabled || props.readOnly) return child
    const isControlled =
      'value' in props ||
      'values' in props ||
      ('type' in props && 'number' in props && 'onNumber' in props)
    if (isControlled) {
      if (typeof child.type === 'string') {
        return React.cloneElement(child as React.ReactElement<Record<string, unknown>>, {
          'aria-invalid': true,
          className: cn(props.className as string | undefined, NATIVE_INVALID_CLS),
        })
      }
      return React.cloneElement(child as React.ReactElement<Record<string, unknown>>, {
        invalid: true,
      })
    }
    if (props.children !== undefined) {
      if (Array.isArray(props.children)) {
        return React.cloneElement(
          child as React.ReactElement<Record<string, unknown>>,
          undefined,
          ...props.children.map(apply),
        )
      }
      return React.cloneElement(child as React.ReactElement<Record<string, unknown>>, {
        children: apply(props.children as React.ReactNode),
      })
    }
    return child
  }
  return apply(node)
}

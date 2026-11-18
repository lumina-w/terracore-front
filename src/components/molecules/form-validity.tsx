import React from 'react'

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
      if ('value' in props) {
        found = true
        filled = filled && isFilled(props.value)
      } else if ('values' in props) {
        found = true
        filled = filled && isFilled(props.values)
      } else if ('checked' in props) {
        found = true
      }
      if (!found || !('value' in props || 'values' in props || 'checked' in props)) {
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

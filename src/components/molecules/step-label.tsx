/** "Paso 2 de 3: Datos de perfil", over the fields of a multi-step form. */
export function StepLabel({
  step,
  total,
  children,
}: {
  step: number
  total: number
  children: React.ReactNode
}) {
  return (
    <p className="text-xs font-semibold text-muted-foreground">
      Paso {step} de {total}: {children}
    </p>
  )
}

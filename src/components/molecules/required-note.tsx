/** "* Campos obligatorios" at the end of a form, with the same mark as the labels. */
export function RequiredNote() {
  return (
    <p className="text-xs text-muted-foreground">
      <span className="text-destructive">*</span> Campos obligatorios
    </p>
  )
}

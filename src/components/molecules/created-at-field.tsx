import { Input } from '@/components/ui/input'
import { FormField } from '@/components/molecules/form-modal'

function formatCreatedAt(value?: string): string {
  const date = value ? new Date(value) : new Date()
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('es-CO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date)
}

/** Immutable timestamp shown in every record form. New records show today's date. */
export function CreatedAtValue({
  id,
  createdAt,
  className,
}: {
  id: string
  createdAt?: string
  className?: string
}) {
  return (
    <>
      <Input
        id={id}
        className={className}
        disabled
        readOnly
        disabledTip="La fecha la asigna el sistema y no se puede editar."
        value={formatCreatedAt(createdAt)}
      />
      <p className="text-xs text-muted-foreground">
        La asigna el sistema. No se edita ni se llena al importar CSV.
      </p>
    </>
  )
}

export function CreatedAtField({
  id,
  createdAt,
  className,
}: {
  id: string
  createdAt?: string
  className?: string
}) {
  return (
    <FormField id={id} label="Fecha de creación">
      <CreatedAtValue id={id} className={className} createdAt={createdAt} />
    </FormField>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export { formatCreatedAt }

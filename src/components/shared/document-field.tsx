import { CustomSelect } from '@/components/shared/form-fields'
import { Input } from '@/components/ui/input'
import {
  DOCUMENT_TYPES,
  documentTypeFromLabel,
  documentTypeLabel,
  filterDocumentNumber,
} from '@/lib/document'
import type { DocumentType } from '@/lib/document'
import { cn } from '@/lib/utils'

const TYPE_LABELS = DOCUMENT_TYPES.map((t) => t.label)

/**
 * Identity document: the type (a dropdown with the two the backend accepts) above the number.
 * The number keeps only what its type allows while typing, and changing the type drops the
 * characters the new type does not take (a CE's letters when going back to a CC).
 */
export function DocumentField({
  type,
  number,
  onType,
  onNumber,
  disabled,
  invalid,
  className,
  numberId,
  describedBy,
  sideBySide,
}: {
  type: DocumentType | ''
  number: string
  onType: (t: DocumentType | '') => void
  onNumber: (n: string) => void
  disabled?: boolean
  invalid?: boolean
  /** Height and radius shared by both controls. */
  className?: string
  numberId?: string
  describedBy?: string
  /** Type and number in two columns from `md` up (stacked below it). */
  sideBySide?: boolean
}) {
  return (
    <div
      className={cn(
        'gap-2',
        sideBySide ? 'grid grid-cols-1 md:grid-cols-2 md:gap-x-4' : 'flex flex-col',
      )}
    >
      <CustomSelect
        value={documentTypeLabel(type)}
        options={TYPE_LABELS}
        placeholder="Tipo de documento"
        ariaLabel="Tipo de documento"
        disabled={disabled}
        invalid={invalid && !type}
        className={className}
        onChange={(label) => {
          const next = documentTypeFromLabel(label)
          onType(next)
          onNumber(filterDocumentNumber(next, number))
        }}
      />
      <Input
        id={numberId}
        type="text"
        inputMode={type === 'CE' ? 'text' : 'numeric'}
        placeholder={type === 'CE' ? 'Número de la cédula de extranjería' : 'Ej. 1032000000'}
        value={number}
        disabled={disabled}
        invalid={invalid}
        aria-describedby={describedBy}
        onChange={(e) => onNumber(filterDocumentNumber(type, e.target.value))}
        className={cn(className)}
      />
    </div>
  )
}

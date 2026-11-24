import { CustomSelect } from '@/components/shared/form-fields'
import { Input } from '@/components/ui/input'
import { INPUT_SIZE, type InputSize } from '@/components/ui/input-size'
import {
  DOCUMENT_TYPES,
  documentTakesLetters,
  documentTypeFromLabel,
  documentTypeLabel,
  filterDocumentNumber,
} from '@/lib/document'
import type { DocumentType } from '@/lib/document'
import { cn } from '@/lib/utils'

const TYPE_LABELS = DOCUMENT_TYPES.map((t) => t.label)

/**
 * Identity document: the type (a dropdown with the types the backend accepts) and the number.
 * The number keeps only what its type allows while typing, and changing the type drops the
 * characters the new type does not take (a passport's letters when going back to a CC).
 */
export function DocumentField({
  type,
  number,
  onType,
  onNumber,
  disabled,
  invalid,
  size,
  className: classNameProp,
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
  /** Same sizes as `Input`, for both controls. */
  size?: InputSize
  /** Height and radius shared by both controls. */
  className?: string
  numberId?: string
  describedBy?: string
  /** Type and number side by side in one row (stacked below `sm`). */
  sideBySide?: boolean
}) {
  const className = cn(size && INPUT_SIZE[size], classNameProp)
  return (
    <div
      className={cn(
        'gap-2',
        sideBySide ? 'grid grid-cols-1 sm:grid-cols-2 sm:gap-x-3 md:gap-x-4' : 'flex flex-col',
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
        inputMode={documentTakesLetters(type) ? 'text' : 'numeric'}
        placeholder={documentTakesLetters(type) ? 'Ej. AB123456' : 'Ej. 1032000000'}
        value={number}
        disabled={disabled}
        invalid={invalid && (Boolean(type) ? true : !number.trim())}
        aria-describedby={describedBy}
        onChange={(e) => onNumber(filterDocumentNumber(type, e.target.value))}
        className={cn(className)}
      />
    </div>
  )
}

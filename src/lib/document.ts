/**
 * Identity document: a type plus the number. The backend (`validate_documento_for_type`)
 * accepts only these two types and checks the number per type.
 */
export type DocumentType = 'CC' | 'CE'

export const DOCUMENT_TYPES: readonly { value: DocumentType; label: string }[] = [
  { value: 'CC', label: 'Cédula de ciudadanía' },
  { value: 'CE', label: 'Cédula de extranjería' },
]

export const documentTypeLabel = (t: string | null | undefined): string =>
  DOCUMENT_TYPES.find((x) => x.value === t)?.label ?? ''

export const documentTypeFromLabel = (label: string): DocumentType | '' =>
  DOCUMENT_TYPES.find((x) => x.label === label)?.value ?? ''

/** Keeps what the type allows while typing: digits for a CC, letters and digits for a CE. */
export function filterDocumentNumber(type: DocumentType | '', value: string): string {
  return type === 'CE' ? value.replace(/[^A-Za-z0-9]/g, '') : value.replace(/\D/g, '')
}

export const DOCUMENT_HINT: Record<DocumentType, string> = {
  CC: 'de 5 a 12 dígitos',
  CE: 'de 4 a 15 letras o números',
}

const CC_RE = /^[0-9]{5,12}$/
const CE_RE = /^[A-Za-z0-9]{4,15}$/

/**
 * Message for a document that does not fit its type, or null. A number needs a type and a
 * type needs a number is not enforced here: an empty number is fine unless `required`.
 */
export function documentError(
  type: DocumentType | '' | null | undefined,
  number: string,
  required = false,
): string | null {
  const n = (number ?? '').trim()
  if (!n) return required ? 'Escribe tu número de documento.' : null
  if (!type) return 'Elige el tipo de documento.'
  if (type === 'CC' && !CC_RE.test(n)) {
    return 'La cédula de ciudadanía lleva de 5 a 12 dígitos, sin símbolos.'
  }
  if (type === 'CE' && !CE_RE.test(n)) {
    return 'La cédula de extranjería lleva de 4 a 15 letras o números.'
  }
  return null
}

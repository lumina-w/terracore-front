/**
 * Identity document: a type plus the number. Mirrors the backend
 * (`validate_documento_for_type`): the types it accepts and the number rule of each one.
 */
export type DocumentType = 'CC' | 'CE' | 'PA' | 'PPT' | 'PEP' | 'DIE'

type DocumentRule = {
  value: DocumentType
  label: string
  /** Letters are allowed (passport, foreign documents) or only digits. */
  alnum: boolean
  min: number
  max: number
  /** Name used inside the error message, with its article. */
  noun: string
}

const RULES: readonly DocumentRule[] = [
  {
    value: 'CC',
    label: 'Cédula de ciudadanía',
    alnum: false,
    min: 5,
    max: 12,
    noun: 'La cédula de ciudadanía',
  },
  {
    value: 'CE',
    label: 'Cédula de extranjería',
    alnum: true,
    min: 4,
    max: 15,
    noun: 'La cédula de extranjería',
  },
  { value: 'PA', label: 'Pasaporte', alnum: true, min: 5, max: 20, noun: 'El pasaporte' },
  {
    value: 'PPT',
    label: 'Permiso por Protección Temporal (PPT)',
    alnum: false,
    min: 4,
    max: 20,
    noun: 'El PPT',
  },
  {
    value: 'PEP',
    label: 'Permiso Especial de Permanencia (PEP)',
    alnum: false,
    min: 4,
    max: 20,
    noun: 'El PEP',
  },
  {
    value: 'DIE',
    label: 'Documento de identificación extranjero',
    alnum: true,
    min: 4,
    max: 20,
    noun: 'El documento extranjero',
  },
]

export const DOCUMENT_TYPES: readonly { value: DocumentType; label: string }[] = RULES.map(
  ({ value, label }) => ({ value, label }),
)

const ruleOf = (t: string | null | undefined) => RULES.find((r) => r.value === t)

export const isDocumentType = (t: unknown): t is DocumentType =>
  typeof t === 'string' && RULES.some((r) => r.value === t)

/** The stored type when it is one the app knows, else empty. */
export const toDocumentType = (t: unknown): DocumentType | '' => (isDocumentType(t) ? t : '')

export const documentTypeLabel = (t: string | null | undefined): string => ruleOf(t)?.label ?? ''

export const documentTypeFromLabel = (label: string): DocumentType | '' =>
  RULES.find((x) => x.label === label)?.value ?? ''

/** True for the types whose number takes letters as well as digits. */
export const documentTakesLetters = (t: DocumentType | ''): boolean => ruleOf(t)?.alnum ?? false

/** Keeps what the type allows while typing: digits, or letters and digits. */
export function filterDocumentNumber(type: DocumentType | '', value: string): string {
  return documentTakesLetters(type) ? value.replace(/[^A-Za-z0-9]/g, '') : value.replace(/\D/g, '')
}

const kindText = (r: DocumentRule) => (r.alnum ? 'letras o números' : 'dígitos')

export function documentHint(type: DocumentType): string {
  const r = ruleOf(type)!
  return `de ${r.min} a ${r.max} ${kindText(r)}`
}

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
  const r = ruleOf(type)
  if (!r) return 'Elige el tipo de documento.'
  const re = r.alnum ? /^[A-Za-z0-9]+$/ : /^[0-9]+$/
  if (!re.test(n) || n.length < r.min || n.length > r.max) {
    return `${r.noun} lleva de ${r.min} a ${r.max} ${kindText(r)}${r.alnum ? '' : ', sin símbolos'}.`
  }
  return null
}

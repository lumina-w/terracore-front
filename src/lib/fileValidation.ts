/**
 * Shared file-type and size validation for every document/media upload in the app.
 *
 * File type is inferred from the leading magic bytes rather than the browser-reported
 * MIME type or filename extension so renamed files are caught consistently.
 */

const startsWith = (bytes: Uint8Array, sig: number[], offset = 0) =>
  bytes.length >= offset + sig.length && sig.every((b, i) => bytes[offset + i] === b)

export type BinaryUploadKind = 'image' | 'pdf' | null

/** Builds the standard user-facing message for a disallowed file type. */
export function unsupportedFileTypeError(allowedLabel: string): string {
  return `No se permite ese tipo de archivo, solo ${allowedLabel}.`
}

/** Detects JPEG, PNG, WEBP or PDF from the leading bytes of a file or byte buffer. */
export function detectBinaryFileKind(head: Uint8Array): BinaryUploadKind {
  const jpeg = startsWith(head, [0xff, 0xd8, 0xff])
  const png = startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const webp =
    startsWith(head, [0x52, 0x49, 0x46, 0x46]) && startsWith(head, [0x57, 0x45, 0x42, 0x50], 8)
  if (jpeg || png || webp) return 'image'
  if (startsWith(head, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf'
  return null
}

export type UploadValidationRule = {
  accept: 'image' | 'image-or-pdf'
  maxBytes: number
  maxBytesMessage: string
  allowedLabel: string
}

/**
 * Validates size and magic bytes of an uploaded image/PDF document.
 * Returns `null` when valid or a localized error message otherwise.
 */
export async function validateUploadFile(
  file: File,
  rule: UploadValidationRule,
): Promise<string | null> {
  if (file.size > rule.maxBytes) return rule.maxBytesMessage
  const typeError = unsupportedFileTypeError(rule.allowedLabel)
  if (file.size === 0) return typeError
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const kind = detectBinaryFileKind(head)
  if (rule.accept === 'image') return kind === 'image' ? null : typeError
  return kind === 'image' || kind === 'pdf' ? null : typeError
}

import { describe, expect, it } from 'vitest'
import { unsupportedFileTypeError, validateUploadFile } from '@/lib/fileValidation'
import { avatarFileError, verificationFileError } from '@/features/usuarios/usuariosService'
import { readImportFile } from '@/lib/importFile'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
const PDF = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34])

describe('fileValidation', () => {
  it('formats the shared unsupported file type message', () => {
    expect(unsupportedFileTypeError('JPG, PNG o WEBP')).toBe(
      'No se permite ese tipo de archivo, solo JPG, PNG o WEBP.',
    )
  })

  it('rejects non-image files for avatar and identity documents with the shared message', async () => {
    const pdfFile = new File([PDF], 'doc.pdf', { type: 'application/pdf' })
    const txtFile = new File(['hola'], 'nota.txt', { type: 'text/plain' })

    expect(await avatarFileError(pdfFile)).toBe(
      'No se permite ese tipo de archivo, solo JPG, PNG o WEBP.',
    )
    expect(await verificationFileError(pdfFile, false)).toBe(
      'No se permite ese tipo de archivo, solo JPG, PNG o WEBP.',
    )
    expect(await verificationFileError(txtFile, true)).toBe(
      'No se permite ese tipo de archivo, solo PDF, JPG, PNG o WEBP.',
    )
  })

  it('accepts valid image and PDF files when allowed', async () => {
    const pngFile = new File([PNG], 'foto.png', { type: 'image/png' })
    const pdfFile = new File([PDF], 'rut.pdf', { type: 'application/pdf' })

    expect(await avatarFileError(pngFile)).toBeNull()
    expect(await verificationFileError(pngFile, false)).toBeNull()
    expect(await verificationFileError(pdfFile, true)).toBeNull()
    expect(
      await validateUploadFile(pdfFile, {
        accept: 'image',
        maxBytes: 1024,
        maxBytesMessage: 'Muy pesado',
        allowedLabel: 'JPG, PNG o WEBP',
      }),
    ).toBe('No se permite ese tipo de archivo, solo JPG, PNG o WEBP.')
  })

  it('rejects PDF and disallowed text extensions in CSV/Excel imports', async () => {
    const pdfRes = await readImportFile(new File([PDF], 'archivo.pdf', { type: 'application/pdf' }))
    expect(pdfRes).toEqual({
      ok: false,
      error: 'No se permite ese tipo de archivo, solo CSV o Excel (.xlsx).',
    })

    const txtRes = await readImportFile(new File(['a,b\n1,2'], 'notas.txt', { type: 'text/plain' }))
    expect(txtRes).toEqual({
      ok: false,
      error: 'No se permite ese tipo de archivo, solo CSV o Excel (.xlsx).',
    })
  })
})

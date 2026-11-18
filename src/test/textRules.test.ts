import { describe, expect, it } from 'vitest'
import { documentError, documentTypeFromLabel, filterDocumentNumber } from '@/lib/document'
import {
  filterAddressText,
  filterCompanyText,
  filterJobTitle,
  filterNit,
  filterPersonName,
} from '@/lib/textRules'

describe('text filters accept accents, ñ and ü', () => {
  it('keeps a full Spanish name', () => {
    expect(filterPersonName('José Ángel Muñoz')).toBe('José Ángel Muñoz')
    expect(filterPersonName("María-José O'Brien Jr.")).toBe("María-José O'Brien Jr.")
    expect(filterPersonName('Güicho Ürrutia')).toBe('Güicho Ürrutia')
  })

  it('composes an accent typed as a combining mark', () => {
    const decomposed = 'José Ángel Muñoz'
    expect(filterPersonName(decomposed)).toBe('José Ángel Muñoz')
  })

  it('still drops what a name does not take', () => {
    expect(filterPersonName('Ana <b>123</b>')).toBe('Ana bb')
    expect(filterPersonName('Ana_7;')).toBe('Ana')
  })

  it('keeps a company name with its punctuation', () => {
    expect(filterCompanyText('Peñuela & Hijos S.A.S.')).toBe('Peñuela & Hijos S.A.S.')
    expect(filterCompanyText('Agrícola 3 (Norte) <x>')).toBe('Agrícola 3 (Norte) x')
  })

  it('keeps a job title and an address', () => {
    expect(filterJobTitle('Gerente de Producción')).toBe('Gerente de Producción')
    expect(filterAddressText('Cra 45 # 12-30, Medellín')).toBe('Cra 45 # 12-30, Medellín')
    expect(filterAddressText('Vereda El Pino {km 3}')).toBe('Vereda El Pino km 3')
  })

  it('keeps NIT and document fields restricted', () => {
    expect(filterNit('900.123.456-7 x')).toBe('900123456-7')
    expect(filterDocumentNumber('CC', '10a32-00')).toBe('103200')
    expect(filterDocumentNumber('CE', 'ab-12 x34')).toBe('ab12x34')
  })
})

describe('document validation by type', () => {
  it('maps the labels to the two types', () => {
    expect(documentTypeFromLabel('Cédula de ciudadanía')).toBe('CC')
    expect(documentTypeFromLabel('Cédula de extranjería')).toBe('CE')
    expect(documentTypeFromLabel('Pasaporte')).toBe('PA')
    expect(documentTypeFromLabel('Licencia')).toBe('')
  })

  it('checks a passport and the migration permits by their own rule', () => {
    expect(documentError('PA', 'AB123456')).toBeNull()
    expect(documentError('PA', 'AB1')).toMatch(/pasaporte/)
    expect(documentError('PPT', '1234567')).toBeNull()
    expect(documentError('PPT', '12A4567')).toMatch(/PPT/)
    expect(documentError('PEP', '123456789012345')).toBeNull()
    expect(documentError('DIE', 'X1234567')).toBeNull()
    expect(filterDocumentNumber('PA', 'ab-12 3')).toBe('ab123')
    expect(filterDocumentNumber('PPT', 'ab-12 3')).toBe('123')
  })

  it('checks a CC as 5 to 12 digits and a CE as 4 to 15 letters or digits', () => {
    expect(documentError('CC', '1032000000')).toBeNull()
    expect(documentError('CC', '1234')).toMatch(/ciudadanía/)
    expect(documentError('CC', '1032a00000')).toMatch(/ciudadanía/)
    expect(documentError('CE', 'AB1234')).toBeNull()
    expect(documentError('CE', '123')).toMatch(/extranjería/)
  })

  it('needs a type once there is a number, and a number when required', () => {
    expect(documentError('', '1032000000')).toMatch(/tipo/i)
    expect(documentError('', '')).toBeNull()
    expect(documentError('CC', '', true)).toMatch(/documento/i)
  })
})

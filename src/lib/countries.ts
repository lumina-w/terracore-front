/**
 * Countries offered by the phone selector: ISO code, Spanish name, dial code and the
 * length of the national number (digits after the dial code). Colombia comes first,
 * then the rest of LATAM, North America, Spain and the rest of the world.
 *
 * The lengths are a sanity check, not a numbering plan: a mobile and a landline
 * differ, so each range is the widest the country realistically uses. The backend
 * only requires `+<1-3 digits> <6-14 digits>`, which every range here satisfies.
 */
export type Country = {
  iso: string
  name: string
  dial: string
  min: number
  max: number
}

const c = (iso: string, name: string, dial: string, min: number, max = min): Country => ({
  iso,
  name,
  dial,
  min,
  max,
})

export const DEFAULT_COUNTRY_ISO = 'CO'

export const COUNTRIES: readonly Country[] = [
  c('CO', 'Colombia', '57', 8, 10),
  // Latin America
  c('AR', 'Argentina', '54', 10, 11),
  c('BO', 'Bolivia', '591', 8),
  c('BR', 'Brasil', '55', 10, 11),
  c('CL', 'Chile', '56', 9),
  c('CR', 'Costa Rica', '506', 8),
  c('CU', 'Cuba', '53', 8),
  c('EC', 'Ecuador', '593', 9),
  c('SV', 'El Salvador', '503', 8),
  c('GT', 'Guatemala', '502', 8),
  c('HN', 'Honduras', '504', 8),
  c('MX', 'México', '52', 10),
  c('NI', 'Nicaragua', '505', 8),
  c('PA', 'Panamá', '507', 7, 8),
  c('PY', 'Paraguay', '595', 9),
  c('PE', 'Perú', '51', 9),
  c('DO', 'República Dominicana', '1', 10),
  c('UY', 'Uruguay', '598', 8, 9),
  c('VE', 'Venezuela', '58', 10),
  // North America and Spain
  c('US', 'Estados Unidos', '1', 10),
  c('CA', 'Canadá', '1', 10),
  c('PR', 'Puerto Rico', '1', 10),
  c('ES', 'España', '34', 9),
  // Rest of the world
  c('DE', 'Alemania', '49', 10, 11),
  c('AU', 'Australia', '61', 9),
  c('BE', 'Bélgica', '32', 8, 9),
  c('CN', 'China', '86', 11),
  c('KR', 'Corea del Sur', '82', 9, 10),
  c('AE', 'Emiratos Árabes Unidos', '971', 9),
  c('FR', 'Francia', '33', 9),
  c('IN', 'India', '91', 10),
  c('IL', 'Israel', '972', 9),
  c('IT', 'Italia', '39', 9, 10),
  c('JP', 'Japón', '81', 10),
  c('NZ', 'Nueva Zelanda', '64', 8, 10),
  c('NL', 'Países Bajos', '31', 9),
  c('PT', 'Portugal', '351', 9),
  c('GB', 'Reino Unido', '44', 10),
  c('RU', 'Rusia', '7', 10),
  c('ZA', 'Sudáfrica', '27', 9),
  c('CH', 'Suiza', '41', 9),
  c('TR', 'Turquía', '90', 10),
]

export function findCountry(iso: string): Country {
  return COUNTRIES.find((x) => x.iso === iso) ?? COUNTRIES[0]
}

/** The first country that owns a dial code (+1 belongs to Estados Unidos before Canadá). */
export function countryByDial(dial: string): Country | undefined {
  return COUNTRIES.find((x) => x.dial === dial)
}

const strip = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Filters the list by name, ISO code or dial code, ignoring accents and the leading "+". */
export function searchCountries(query: string): readonly Country[] {
  const q = strip(query.trim()).replace(/^\+/, '')
  if (!q) return COUNTRIES
  return COUNTRIES.filter(
    (x) => strip(x.name).includes(q) || x.iso.toLowerCase() === q || x.dial.startsWith(q),
  )
}

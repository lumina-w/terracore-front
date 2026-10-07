import { describe, expect, it } from 'vitest'
import {
  accessTime,
  formatLastAccess,
  localDay,
  noAccessText,
  relativeAccess,
} from '@/lib/lastAccess'
import { fromBackend } from '@/features/usuarios/usuariosService'

const NOW = new Date('2026-10-06T15:00:00Z')

describe('last access', () => {
  it('shows the local date-time and the relative text', () => {
    const iso = '2026-10-06T13:00:00Z'
    const d = new Date(iso)
    const la = formatLastAccess(iso, NOW)
    expect(la?.rel).toBe('hace 2 h')
    expect(la?.abs).toContain(String(d.getFullYear()))
    expect(la?.abs).toMatch(/^\d{2}\/\d{2}\/\d{4} · \d{2}:\d{2}$/)
    expect(
      la?.abs.endsWith(
        `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
      ),
    ).toBe(true)
  })

  it('has readable relative steps and never goes negative', () => {
    expect(relativeAccess(-5000)).toBe('ahora mismo')
    expect(relativeAccess(5 * 60000)).toBe('hace 5 min')
    expect(relativeAccess(3 * 86400000)).toBe('hace 3 d')
    expect(relativeAccess(70 * 86400000)).toBe('hace 2 meses')
  })

  it('returns null for empty or invalid values', () => {
    expect(formatLastAccess('', NOW)).toBeNull()
    expect(formatLastAccess(null, NOW)).toBeNull()
    expect(formatLastAccess('nope', NOW)).toBeNull()
    expect(accessTime(null)).toBe(0)
    expect(localDay('')).toBe('')
  })

  it('says "Sin accesos" when the user never signed in and a dash when the API does not share it', () => {
    expect(noAccessText(true)).toBe('Sin accesos')
    expect(noAccessText(false)).toBe('—')
    const base = {
      id: 'u',
      code: 'USR-001',
      full_name: 'Ana',
      role: 'admin' as const,
      is_active: true,
    }
    const never = fromBackend({ ...base, last_login: null })
    expect(never.ultimoAcceso).toBe('')
    expect(never.ultimoAccesoVisible).toBe(true)
    const directory = fromBackend(base)
    expect(directory.ultimoAccesoVisible).toBe(false)
    expect(fromBackend({ ...base, last_login: '2026-10-06T13:00:00Z' }).ultimoAcceso).toBe(
      '2026-10-06T13:00:00Z',
    )
  })
})

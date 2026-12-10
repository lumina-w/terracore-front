import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/db', async () => (await import('@/test/fakeDexie')).fakeDbModule())

import { render, screen } from '@testing-library/react'
import { ImportProgressBar } from '@/components/shared/CsvImportModal'
import { idSpec, matchesIdFormat } from '@/components/shared/importCommon'
import { queueImportedRows, withImportProgress } from '@/lib/offlineImport'
import { parseHerramientasCsv } from '@/features/herramientas/herramientasImport'
import { TOOL_IMPORT_HEADERS } from '@/features/herramientas/importSpecs'

describe('ImportProgressBar', () => {
  it('shows the share of the file read', () => {
    render(<ImportProgressBar phase={{ kind: 'reading', fraction: 0.42 }} />)
    expect(screen.getByText('Leyendo archivo… 42%')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '42')
  })

  it('has no figure while the server checks the whole file', () => {
    render(<ImportProgressBar phase={{ kind: 'importing', total: 12, done: null }} />)
    expect(screen.getByText('Enviando 12 filas al servidor…')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow')
  })

  it('counts the rows saved on the device', () => {
    render(<ImportProgressBar phase={{ kind: 'importing', total: 4, done: 3 }} />)
    expect(screen.getByText('Guardando en este dispositivo: 3 de 4 filas')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '75')
  })
})

describe('withImportProgress', () => {
  it('reports each row queued offline, then stops reporting', async () => {
    const seen: [number, number][] = []
    await withImportProgress(
      (done, total) => seen.push([done, total]),
      () => queueImportedRows('tools', [{ name: 'Pala' }, { name: 'Azadón' }]),
    )
    expect(seen).toEqual([
      [0, 2],
      [1, 2],
      [2, 2],
    ])
    await queueImportedRows('tools', [{ name: 'Rastrillo' }])
    expect(seen).toHaveLength(3)
  })
})

describe('ID column', () => {
  it('checks PREFIJO-NNN', () => {
    expect(matchesIdFormat('HER-001', 'HER')).toBe(true)
    expect(matchesIdFormat('HER-1', 'HER')).toBe(false)
    expect(matchesIdFormat('INS-001', 'HER')).toBe(false)
  })

  it('lists the prefix rules like Animales', () => {
    const { rule } = idSpec({
      desc: 'x',
      ex: 'INS-001',
      prefixes: [['INS', 'insumo']],
      blankGenerates: true,
    })
    expect(rule?.format).toBe('PREFIJO-NNN')
    render(<>{rule?.values}</>)
    expect(screen.getByText('INS')).toBeInTheDocument()
    expect(rule?.rules).toContain('Si lo dejas vacío, el sistema lo genera')
    expect(rule?.rules).toContain('Único e irrepetible en el sistema')
  })

  it('refuses a tool ID out of the HER-NNN format', () => {
    const header = TOOL_IMPORT_HEADERS.join(',')
    const res = parseHerramientasCsv(
      `${header}\nPALA-1,Pala,Bueno,2026-01-10,10000,0,,\nHER-002,Azadón,Bueno,2026-01-10,10000,0,,`,
    )
    expect(res.rows[0].ok).toBe(false)
    expect(res.rows[0].error).toMatch(/PREFIJO-NNN \(ej: HER-001\)/)
    expect(res.rows[1].ok).toBe(true)
  })
})

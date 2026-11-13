import { describe, it, expect } from 'vitest'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, screen } from '@testing-library/react'
import { ResourcesTab } from '@/features/finance/ResourcesTab'
import { FINANCE_RESOURCES, financeResources } from '@/features/finance/resources'
import { visibleFinanceTabs } from '@/features/finance/tabs'

describe('finance resources', () => {
  it('offers the Semilla guide only to Semilla', () => {
    expect(financeResources('semilla').map((r) => r.id)).toEqual(['guia-semilla'])
    expect(financeResources('profesional')).toEqual([])
    expect(financeResources('enterprise')).toEqual([])
  })

  it('hides the Recursos tab from a plan with no guide', () => {
    expect(visibleFinanceTabs('semilla').map((t) => t.key)).toContain('recursos')
    expect(visibleFinanceTabs('profesional').map((t) => t.key)).not.toContain('recursos')
    expect(visibleFinanceTabs('enterprise').map((t) => t.key)).not.toContain('recursos')
  })

  it('points every resource at a file that ships in public/', () => {
    for (const resource of FINANCE_RESOURCES) {
      expect(existsSync(resolve(__dirname, '../../public', `.${resource.href}`))).toBe(true)
    }
  })

  it('lets the user open the guide in a new tab and download it', () => {
    render(<ResourcesTab planLevel="semilla" />)

    expect(screen.getByText('Cómo se calculan tus finanzas en Semilla')).toBeInTheDocument()
    const open = screen.getByRole('link', { name: /ver guía/i })
    expect(open).toHaveAttribute('href', '/recursos/finanzas-plan-semilla.pdf')
    expect(open).toHaveAttribute('target', '_blank')
    expect(open).toHaveAttribute('rel', 'noopener noreferrer')
    const download = screen.getByRole('link', { name: /descargar pdf/i })
    expect(download).toHaveAttribute('href', '/recursos/finanzas-plan-semilla.pdf')
    expect(download).toHaveAttribute('download', 'TerraCore - Finanzas plan Semilla.pdf')
  })
})

import { describe, it, expect } from 'vitest'

// Each module's create button carries the module's own icon (the one in the
// sidebar, or the entity's for the finance tabs), never a generic plus.
const SOURCES = import.meta.glob('/src/features/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const CASES: [file: string, label: string, icon: string][] = [
  ['animales/animales-page.tsx', 'Agregar animal', 'beef'],
  ['cultivos/cultivos-page.tsx', 'Agregar cultivo', 'sprout'],
  ['insumos/insumos-page.tsx', 'Agregar insumo', 'package'],
  ['herramientas/herramientas-page.tsx', 'Agregar herramienta', 'wrench'],
  ['produccion/produccion-page.tsx', 'Agregar lote', 'trending-up'],
  ['salud-animal/salud-animal-page.tsx', 'Agregar vacuna', 'syringe'],
  ['facilities/facilities-page.tsx', 'Agregar sede', 'map-pin'],
  ['finance/tabs.ts', 'Agregar venta', 'hand-coins'],
  ['finance/tabs.ts', 'Agregar gasto', 'receipt'],
  ['finance/tabs.ts', 'Agregar compra', 'shopping-cart'],
  ['finance/tabs.ts', 'Agregar proveedor', 'truck'],
  ['finance/tabs.ts', 'Agregar trabajador', 'hard-hat'],
  ['finance/tabs.ts', 'Agregar pérdida', 'trending-down'],
]

/**
 * Icon names of every `<Button>` whose text is exactly `label`, of `ModuleActions`
 * creating it, and of a tab's create action (`label: '...', icon: '...'`).
 */
function buttonIcons(src: string, label: string): string[] {
  const out: string[] = []
  for (const chunk of src.split(/<Button\b/).slice(1)) {
    const body = chunk.slice(0, chunk.indexOf('</Button>'))
    const text = body.slice(body.lastIndexOf('>') + 1).trim()
    if (text !== label) continue
    const icon = /iconLeft=\{<Icon name="([^"]+)"/.exec(body)
    if (icon) out.push(icon[1])
  }
  const shared = new RegExp(`createLabel="${label}"\\s*createIcon="([^"]+)"`, 'g')
  for (const m of src.matchAll(shared)) out.push(m[1])
  const tab = new RegExp(`label: '${label}',\\s*icon: '([^']+)'`, 'g')
  for (const m of src.matchAll(tab)) out.push(m[1])
  return out
}

describe('create buttons use the module icon', () => {
  it.each(CASES)('%s: "%s" uses %s', (file, label, icon) => {
    const icons = buttonIcons(SOURCES[`/src/features/${file}`], label)
    expect(icons.length).toBeGreaterThan(0)
    expect(icons.every((i) => i === icon)).toBe(true)
  })
})

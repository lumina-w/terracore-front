import { describe, it, expect } from 'vitest'

// Each module's create button carries the module's own icon (the one in the
// sidebar, or the entity's for the finance tabs), never a generic plus.
const SOURCES = import.meta.glob('/src/features/**/*.tsx', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const CASES: [file: string, label: string, icon: string][] = [
  ['animales/animales-page.tsx', 'Nuevo animal', 'beef'],
  ['cultivos/cultivos-page.tsx', 'Nuevo cultivo', 'sprout'],
  ['insumos/insumos-page.tsx', 'Nuevo insumo', 'package'],
  ['herramientas/herramientas-page.tsx', 'Nueva herramienta', 'wrench'],
  ['produccion/produccion-page.tsx', 'Nuevo lote', 'trending-up'],
  ['salud-animal/salud-animal-page.tsx', 'Registrar vacuna', 'syringe'],
  ['facilities/facilities-page.tsx', 'Nueva sede', 'map-pin'],
  ['finance/SuppliersTab.tsx', 'Nuevo proveedor', 'truck'],
  ['finance/PurchasesTab.tsx', 'Nueva compra', 'shopping-cart'],
  ['finance/LossesTab.tsx', 'Nueva pérdida', 'trending-down'],
]

/** Icon names of every `<Button>` whose text is exactly `label`, and of `ModuleActions` creating it. */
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
  return out
}

describe('create buttons use the module icon', () => {
  it.each(CASES)('%s: "%s" uses %s', (file, label, icon) => {
    const icons = buttonIcons(SOURCES[`/src/features/${file}`], label)
    expect(icons.length).toBeGreaterThan(0)
    expect(icons.every((i) => i === icon)).toBe(true)
  })
})

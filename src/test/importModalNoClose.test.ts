import { describe, it, expect } from 'vitest'

// The import modals close with their own Cancelar button: no top-right X.
const SOURCES = import.meta.glob(
  [
    '/src/features/animales/animales-page.tsx',
    '/src/features/insumos/insumos-page.tsx',
    '/src/features/herramientas/herramientas-page.tsx',
    '/src/features/produccion/produccion-page.tsx',
    '/src/features/salud-animal/salud-animal-page.tsx',
    '/src/components/shared/CsvImportModal.tsx',
  ],
  { query: '?raw', import: 'default', eager: true },
) as Record<string, string>

describe('import modals', () => {
  it.each(Object.keys(SOURCES))('%s hides the X of its import modal', (file) => {
    const src = SOURCES[file]
    if (file.includes('salud-animal')) {
      const header = src.slice(src.indexOf('Importar historiales sanitarios'))
      expect(header.slice(0, 800)).not.toMatch(/aria-label="Cerrar"/)
    } else {
      // The modal wrapper is rendered with the bare `hideClose` prop.
      expect(src).toMatch(/^\s+hideClose\s*$/m)
    }
  })
})

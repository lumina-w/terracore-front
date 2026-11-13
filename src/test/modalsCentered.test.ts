import { describe, it, expect } from 'vitest'

// Every modal opens as a card centered on screen, on every width: no side
// drawer pinned to the right and no bottom sheet. The detail views of Animales,
// Cultivos, Insumos, Producción and Notificaciones used to be one or the other.
const DETAIL_MODALS = [
  'src/components/animals/AnimalDetailModal.tsx',
  'src/components/crops/CropDetailModal.tsx',
  // The shared shell: SupplyDetailModal (and the others as they move to it) render through it.
  'src/components/molecules/detail-modal.tsx',
  'src/components/NotificationDetailModal.tsx',
]

const SOURCES = import.meta.glob(['/src/**/*.tsx', '!/src/test/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

describe('modals are centered', () => {
  it.each(DETAIL_MODALS)('%s opens as a centered card', (file) => {
    const src = SOURCES[`/${file}`]
    expect(src).toBeDefined()
    expect(src).toMatch(/fixed inset-0[^"]*items-center justify-center/)
    expect(src).not.toMatch(/md:right-3/)
    expect(src).not.toMatch(/rounded-t-3xl/)
  })

  it.each([
    'src/components/supplies/SupplyDetailModal.tsx',
    'src/features/produccion/BatchDetailModal.tsx',
  ])('%s uses the shared DetailModal', (file) => {
    expect(SOURCES[`/${file}`]).toMatch(/<DetailModal\b/)
  })

  it('no overlay in the app pins a dialog to the right or the bottom', () => {
    const offenders = Object.entries(SOURCES)
      .filter(([file, src]) => {
        // Menus (the mobile nav, the row actions) are not dialogs and stay sheets.
        if (/MobileNav|usuarios-page/.test(file)) return false
        return /role="dialog"[\s\S]{0,400}(md:right-3|rounded-t-3xl)/.test(src)
      })
      .map(([file]) => file)
    expect(offenders).toEqual([])
  })
})

# Testing: TerraCore Frontend

Última actualización: 2026-11-17

## Stack

| Herramienta               | Versión | Rol                                              |
| ------------------------- | ------- | ------------------------------------------------ |
| Vitest                    | 5.x     | Test runner (compatible con Vite)                |
| jsdom                     | 29.x    | Entorno DOM para tests de componentes            |
| @testing-library/react    | 16.x    | Renderizado y queries de componentes             |
| @testing-library/jest-dom | 7.x     | Matchers adicionales (`toBeInTheDocument`, etc.) |
| @vitest/coverage-v8       | 5.x     | Cobertura de código (proveedor V8)               |

Configurado en `vite.config.ts` (campo `test`):

```ts
test: {
  environment: 'jsdom',
  globals: true,
  setupFiles: ['./src/test/setup.ts'],
  css: false,
  // .claude guarda worktrees de agentes: su copia de la suite no corre contra este checkout
  exclude: ['**/node_modules/**', '**/dist/**', '**/.claude/**'],
  // Los formularios de varios pasos tecleados con user-event pasaban los 5 s por defecto en la corrida paralela
  testTimeout: 15_000,
}
```

`src/test/setup.ts` importa `@testing-library/jest-dom/vitest` para extender los matchers de Vitest.

## Comandos

```bash
npm run test            # Corre todos los tests una vez (CI mode)
npm run test:watch      # Modo watch: re-corre al guardar
npm run test:coverage   # Genera reporte de cobertura en coverage/
```

## Tamaño de la suite

**289 archivos de test y 2718 tests**. 285 viven en `src/test/`, junto a
los ayudantes que no son tests (`setup.ts`, `fakeDexie.ts`, `liveQuery.ts`, `fakeSupplyServer.ts`,
`xlsxFixture.ts`); los otros 4 van junto a su componente (`components/dashboard/*.test.ts`,
`components/molecules/page-header.test.tsx`). Regenera el conteo con `npm run test`: la tabla de
abajo lista los archivos por tema, no cada uno.

## Archivos de test

Los de `src/test/`:

| Archivo                                                                         | Qué prueba                                                                                                                                                                                                                           |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `facilitiesPage.test.tsx`                                                       | Página de sedes, su formulario y el modal de accesos por sede                                                                                                                                                                        |
| `facilitiesService.test.ts`                                                     | Servicio de sedes y límite de sedes por plan                                                                                                                                                                                         |
| `facilityScope.test.tsx`                                                        | `withFacility`, `scopedToFacility`, selector y badge de sede                                                                                                                                                                         |
| `finance.test.tsx`                                                              | Tabs de finanzas por plan y mapeo del backend                                                                                                                                                                                        |
| `importValidation.test.tsx`                                                     | Validación de imports de módulos                                                                                                                                                                                                     |
| `location.test.ts`                                                              | Lógica de ubicación                                                                                                                                                                                                                  |
| `plan.test.ts`                                                                  | `isProfessionalOrEnterprise()` y `allowsCollaboratorRole()`                                                                                                                                                                          |
| `planAccess.test.tsx`                                                           | Control de acceso según plan del tenant                                                                                                                                                                                              |
| `planRecommendation.test.ts`                                                    | Lógica de `src/lib/planRecommendation.ts`                                                                                                                                                                                            |
| `mobileNav.test.tsx`                                                            | Visibilidad de los ítems del menú inferior por plan, rol y tipo de operación, y cierre de sesión                                                                                                                                     |
| `sidebarNav.test.tsx`, `sidebarLogout.test.tsx`                                 | Lo mismo para el menú lateral (desktop): gating, perfil y cierre de sesión                                                                                                                                                           |
| `navParity.test.tsx`                                                            | Paridad: el lateral y el menú inferior ofrecen los mismos ítems y acciones para varios roles, planes y operaciones, y cada uno se oculta en el tamaño del otro                                                                       |
| `facilityGuard.test.ts`, `facilityMandatory.test.ts`                            | Sede obligatoria: `resolve()` de `useWriteFacility` (sede del registro, la del encabezado o la única activa) y el rechazo de cada hook de creación y de cada importe sin sede                                                        |
| `facilityRequiredModal.test.tsx`                                                | `FacilityRequiredModal`: "Primero crea una sede" y el selector cuando hay varias sedes                                                                                                                                               |
| `onboardingGuide.test.tsx`                                                      | Guía del primer ingreso del Panel (solo admin): pasos derivados de los datos y "Ocultar guía" por usuario                                                                                                                            |
| `importFile.test.ts`                                                            | `readImportFile()`: CSV o `.xlsx` por contenido, rechazo de `.xls` y `.xlsm`, topes de tamaño, filas y columnas, fechas `YYYY-MM-DD` (usa `xlsxFixture.ts`)                                                                          |
| `offlineImports.test.ts`                                                        | Importaciones CSV y Excel sin conexión: cada fila es una creación pendiente                                                                                                                                                          |
| `localEffects.test.ts`                                                          | Efectos entre módulos en Dexie (`local_effects`): stock provisional al crear, editar o borrar un lote y al crear o borrar una vacuna sin conexión, reversión y `sent`; con conexión, el lote viaja solo y el stock llega por el pull |
| `notificationPreferences.test.tsx`                                              | Modal de preferencias: opt-in de WhatsApp, categorías y guardado encolado                                                                                                                                                            |
| `adminRoute.test.tsx`, `operationRoute.test.tsx`, `routeGuardsSession.test.tsx` | Guards `AdminRoute`, `OperationRoute` y la espera de sesión antes de decidir                                                                                                                                                         |
| `csvExport.test.tsx`                                                            | El botón de exportar CSV: oculto en Semilla (`csvExport` de `useModuleAccess`) y por rol                                                                                                                                             |
| `cultivosCsv.test.ts`, `cropView.test.ts`                                       | Importación CSV y vista de Cultivos, incluido el tipo Hortalizas (`HOR`)                                                                                                                                                             |
| `apiCache.test.ts`                                                              | Lectura sin conexión desde la caché de la API, errores sin conexión, Cultivos offline                                                                                                                                                |
| `subscriptionCancel.test.tsx`                                                   | Cancelación y reactivación de la suscripción                                                                                                                                                                                         |
| `trial-ui.test.tsx`                                                             | UI del período de prueba (modal de recomendación de plan, campana, guards)                                                                                                                                                           |
| `useModuleAccess.test.ts`                                                       | Hook `useModuleAccess`                                                                                                                                                                                                               |
| `useRole.test.ts`                                                               | Hook `useRole` y el gate de exportación por rol (el plan va en `useModuleAccess`)                                                                                                                                                    |
| `useTrialGuard.test.ts`                                                         | Hook `useTrialGuard`                                                                                                                                                                                                                 |

## Escribir un test

### Test de hook

El patrón habitual es mockear el hook del que cuelga el dato en vez de montar los
providers reales, porque casi todos leen del API:

```ts
import { describe, it, expect, vi } from 'vitest'
import { renderHook } from '@testing-library/react'

vi.mock('@/hooks/useTenantStatus', () => ({ useTenantStatus: vi.fn() }))

import { useTenantStatus } from '@/hooks/useTenantStatus'
import { useModuleAccess } from '@/hooks/useModuleAccess'

it('bloquea Herramientas si el plan no lo incluye', () => {
  vi.mocked(useTenantStatus).mockReturnValue({ ...BASE, plan: 'semilla' })
  const { result } = renderHook(() => useModuleAccess())
  expect(result.current.tools).toBe(false)
})
```

`useModuleAccess()` no recibe argumentos: devuelve un objeto con un booleano por
módulo. Ver `src/test/useModuleAccess.test.ts` para el `BASE` completo.

### Test de componente

```tsx
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AccountBanner } from '@/components/billing/AccountBanner'

it('muestra los días restantes', () => {
  render(
    <MemoryRouter>
      <AccountBanner status={{ ...TRIAL, days_remaining: 5 }} />
    </MemoryRouter>,
  )
  expect(screen.getByText(/en 5 días/i)).toBeInTheDocument()
})
```

`AccountBanner` recibe el estado de facturación entero, no los días sueltos: `accountBanner()`
(`src/lib/accountBanner.ts`) decide con `billing_status`, `is_trial`, `trial_expired` y
`has_payment_method` si se pinta y cuál de los avisos muestra. Sus acciones son enlaces, por eso
va dentro de un `MemoryRouter`. Ver `src/test/accountBanner.test.tsx` para el `TRIAL` completo.

## Cobertura

```bash
npm run test:coverage
# Abre coverage/index.html para ver el reporte visual
```

El reporte se genera en `coverage/` (excluido por `.gitignore`).

## Notas

- No hay tests E2E configurados (Playwright/Cypress no están instalados).
- Dexie se simula con `src/test/fakeDexie.ts` y `useLiveQuery` con `src/test/liveQuery.ts`: una tabla nueva de Dexie también va en `fakeDexie.ts`.
- Los tests de componentes no requieren CSS: `css: false` en la config de Vitest.
- `globals: true` habilita `describe`, `it`, `expect` sin importar explícitamente de vitest.

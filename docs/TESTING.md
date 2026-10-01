# Testing — TerraCore Frontend

## Stack

| Herramienta               | Versión | Rol                                              |
| ------------------------- | ------- | ------------------------------------------------ |
| Vitest                    | 4.x     | Test runner (compatible con Vite)                |
| jsdom                     | 29.x    | Entorno DOM para tests de componentes            |
| @testing-library/react    | 16.x    | Renderizado y queries de componentes             |
| @testing-library/jest-dom | 6.x     | Matchers adicionales (`toBeInTheDocument`, etc.) |
| @vitest/coverage-v8       | 4.x     | Cobertura de código (proveedor V8)               |

Configurado en `vite.config.ts` (campo `test`):

```ts
test: {
  environment: 'jsdom',
  globals: true,
  setupFiles: ['./src/test/setup.ts'],
  css: false,
  exclude: ['**/node_modules/**', '**/dist/**', '**/.claude/**'],
}
```

`src/test/setup.ts` importa `@testing-library/jest-dom` para extender los matchers de Vitest.

## Comandos

```bash
npm run test            # Corre todos los tests una vez (CI mode)
npm run test:watch      # Modo watch — re-corre al guardar
npm run test:coverage   # Genera reporte de cobertura en coverage/
```

## Archivos de test

Los tests viven en `src/test/`:

| Archivo                                         | Qué prueba                                                                                                                                                     |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `facilitiesPage.test.tsx`                       | Páginas de sedes y de permisos por sede                                                                                                                        |
| `facilitiesService.test.ts`                     | Servicio de sedes y límite de sedes por plan                                                                                                                   |
| `facilityScope.test.tsx`                        | `withFacility`, `scopedToFacility`, selector y badge de sede                                                                                                   |
| `finance.test.tsx`                              | Tabs de finanzas por plan y mapeo del backend                                                                                                                  |
| `importValidation.test.tsx`                     | Validación de imports de módulos                                                                                                                               |
| `location.test.ts`                              | Lógica de ubicación                                                                                                                                            |
| `plan.test.ts`                                  | `isProfessionalOrEnterprise()` y `allowsCollaboratorRole()`                                                                                                    |
| `planAccess.test.tsx`                           | Control de acceso según plan del tenant                                                                                                                        |
| `planRecommendation.test.ts`                    | Lógica de `src/lib/planRecommendation.ts`                                                                                                                      |
| `mobileNav.test.tsx`                            | Visibilidad de los ítems del menú inferior por plan, rol y tipo de operación, y cierre de sesión                                                               |
| `sidebarNav.test.tsx`, `sidebarLogout.test.tsx` | Lo mismo para el menú lateral (desktop): gating, perfil y cierre de sesión                                                                                     |
| `navParity.test.tsx`                            | Paridad: el lateral y el menú inferior ofrecen los mismos ítems y acciones para varios roles, planes y operaciones, y cada uno se oculta en el tamaño del otro |
| `apiCache.test.ts`                              | Lectura sin conexión desde la caché de la API, errores sin conexión, Cultivos offline                                                                          |
| `subscriptionCancel.test.tsx`                   | Cancelación y reactivación de la suscripción                                                                                                                   |
| `trial-ui.test.tsx`                             | UI del período de prueba (TrialBanner, guards)                                                                                                                 |
| `useModuleAccess.test.ts`                       | Hook `useModuleAccess`                                                                                                                                         |
| `useRole.test.ts`                               | Hook `useRole` y el gate de exportación por plan                                                                                                               |
| `useTrialGuard.test.ts`                         | Hook `useTrialGuard`                                                                                                                                           |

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
import { TrialBanner } from '@/components/shared/TrialBanner'

it('muestra los días restantes', () => {
  render(<TrialBanner status={{ ...BASE, is_trial: true, days_remaining: 5 }} />)
  expect(screen.getByText(/5 días/i)).toBeInTheDocument()
})
```

`TrialBanner` recibe el `TenantStatus` entero, no los días sueltos: decide con
`is_trial` y `trial_expired` si se pinta y cuál de los dos mensajes muestra.

## Cobertura

```bash
npm run test:coverage
# Abre coverage/index.html para ver el reporte visual
```

El reporte se genera en `coverage/` (excluido por `.gitignore`).

## Notas

- No hay tests E2E configurados (Playwright/Cypress no están instalados).
- Los tests de componentes no requieren CSS — `css: false` en la config de Vitest.
- `globals: true` habilita `describe`, `it`, `expect` sin importar explícitamente de vitest.

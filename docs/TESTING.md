# Testing — TerraCore Frontend

## Stack

| Herramienta | Versión | Rol |
|-------------|---------|-----|
| Vitest | 4.x | Test runner (compatible con Vite) |
| jsdom | 29.x | Entorno DOM para tests de componentes |
| @testing-library/react | 16.x | Renderizado y queries de componentes |
| @testing-library/jest-dom | 6.x | Matchers adicionales (`toBeInTheDocument`, etc.) |
| @vitest/coverage-v8 | 4.x | Cobertura de código (proveedor V8) |

Configurado en `vite.config.ts` (campo `test`):

```ts
test: {
  environment: 'jsdom',
  globals: true,
  setupFiles: ['./src/test/setup.ts'],
  css: false,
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

| Archivo | Qué prueba |
|---------|-----------|
| `importValidation.test.tsx` | Validación de imports de módulos |
| `location.test.ts` | Lógica de ubicación |
| `planAccess.test.tsx` | Control de acceso según plan del tenant |
| `planRecommendation.test.ts` | Lógica de `src/lib/planRecommendation.ts` |
| `trial-ui.test.tsx` | UI del período de prueba (TrialBanner, guards) |
| `useModuleAccess.test.ts` | Hook `useModuleAccess` |
| `useTrialGuard.test.ts` | Hook `useTrialGuard` |

## Escribir un test

### Test de hook

```ts
import { renderHook } from '@testing-library/react'
import { useModuleAccess } from '@/hooks/useModuleAccess'

test('bloquea módulo si plan no lo incluye', () => {
  const { result } = renderHook(() => useModuleAccess('tools'), {
    wrapper: /* AuthProvider con plan básico */,
  })
  expect(result.current.hasAccess).toBe(false)
})
```

### Test de componente

```tsx
import { render, screen } from '@testing-library/react'
import { TrialBanner } from '@/components/shared/TrialBanner'

test('muestra días restantes', () => {
  render(<TrialBanner daysLeft={5} />)
  expect(screen.getByText(/5 días/i)).toBeInTheDocument()
})
```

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

# Arquitectura — TerraCore Frontend

## Stack

| Capa | Tecnología |
|------|-----------|
| Build | Vite 8, TypeScript 6 (strict) |
| UI | React 19, React Router 7 |
| Estilos | Tailwind v4 vía `@tailwindcss/vite` (sin `tailwind.config.js`) |
| Charts | Recharts 3 |
| Íconos | lucide-react |
| Auth | @react-oauth/google, JWT en localStorage/sessionStorage |
| Testing | Vitest + jsdom + @testing-library/react |
| Linting | ESLint 10 + typescript-eslint |
| Hosting | Netlify (SPA fallback + CSP headers) |

## Estructura de carpetas

```
src/
├── App.tsx                        # BrowserRouter + route guards + lazy loading
├── main.tsx                       # Entry point: monta <App />
├── index.css                      # Tailwind @import + reset global
├── vite-env.d.ts
│
├── components/
│   ├── dashboard/                 # Widgets y charts del dashboard
│   ├── layout/
│   │   ├── AppLayout.tsx          # Shell: sidebar colapsable + header
│   │   ├── SidebarNav.tsx         # Navegación lateral
│   │   └── PlanRoute.tsx          # Guard de plan (extiende ProtectedRoute)
│   ├── molecules/                 # InputGroup, SegmentedControl
│   ├── shared/                    # PageLoader, modales, NotificacionesCampana, TrialBanner
│   └── ui/                        # button, checkbox, input, label, icon (primitivos)
│
├── context/
│   ├── auth-context.tsx           # AuthProvider + useAuth hook
│   └── facility-context.tsx       # Sede activa: FacilityProvider + useActiveFacility
│
├── features/                      # Un folder por dominio
│   ├── animales/                  # page + service + types
│   ├── auth/                      # login, forgot-password, reset-password,
│   │                              # AcceptInvitationPage, ChangePasswordPage
│   ├── dashboard/                 # DashboardPage
│   ├── facilities/                # Sedes: page + permissions page + service + types
│   ├── finance/                   # page + service + types (detalle por plan)
│   ├── herramientas/              # page + service + types (plan-gated)
│   ├── insumos/                   # page + service + types
│   ├── notifications/             # NotificationsPage (ruta: /activity)
│   ├── produccion/                # page + service + types
│   ├── salud-animal/              # page + service + types
│   └── usuarios/                  # page + service + types
│
├── hooks/                         # Hooks de estado + CRUD por feature
│   ├── useAnimales.ts
│   ├── useFinance.ts              # Resumen, histórico, proveedores, compras, pérdidas
│   ├── useHerramientas.ts
│   ├── useInsumos.ts
│   ├── useFacilities.ts           # Sedes: listado + CRUD
│   ├── useFacilityPermissions.ts  # Accesos usuario-sede (solo admin)
│   ├── useModuleAccess.ts         # Verifica acceso a módulos según plan
│   ├── useNotifications.ts
│   ├── useProduccion.ts
│   ├── useRole.ts                 # Rol del usuario (admin, viewer, etc.)
│   ├── useSaludAnimal.ts
│   ├── useTenantStatus.ts         # Estado del tenant (trial, activo, suspendido)
│   ├── useTrialGuard.ts           # Lógica del período de prueba
│   └── useUsuarios.ts
│
├── lib/
│   ├── utils.ts                   # cn() — merges Tailwind clases con clsx + tailwind-merge
│   └── planRecommendation.ts      # Lógica de recomendación de plan
│
├── pages/
│   ├── NotFound.tsx               # Página 404
│   └── reset-password.tsx
│
├── services/
│   ├── auth.ts                    # fetchWithAuth(), apiFetch(), getAuthHeader(), token mgmt
│   ├── csvActivity.ts             # Export de actividad en CSV
│   └── exportRequest.ts          # Solicitudes de exportación
│
└── test/                          # Tests con Vitest
    ├── setup.ts                   # Importa @testing-library/jest-dom
    ├── importValidation.test.tsx
    ├── location.test.ts
    ├── planAccess.test.tsx
    ├── planRecommendation.test.ts
    ├── trial-ui.test.tsx
    ├── useModuleAccess.test.ts
    └── useTrialGuard.test.ts
```

## Patrón feature module

Cada feature es autónoma:

```
features/<nombre>/
├── <nombre>-page.tsx    # Componente página (solo UI + llama al hook)
├── <nombre>Service.ts   # Funciones fetch (get, create, update, delete)
└── types.ts             # Interfaces TypeScript del dominio
```

Los features **no se importan entre sí**. El código cross-cutting vive en `shared/`, `hooks/`, o `services/`.

## Mapeo backend ↔ frontend

Los servicios incluyen funciones `fromBackend()` / `toBackend()` para traducir entre snake_case del API Django y camelCase del frontend.

## State management

Sin librería de estado global (sin Redux/Zustand). El estado vive en:
1. `AuthContext` — sesión del usuario (token, rol, plan, mustChangePassword)
2. Hooks por feature — `{ data, loading, error, create, update, remove }`
3. Estado local en componentes — formularios, modales, filtros

## Routing

Toda la definición de rutas está en `App.tsx`. Tres tipos de guard:

| Guard | Comportamiento |
|-------|---------------|
| `ProtectedRoute` | Redirige a `/login` si no hay token; redirige a `/change-password` si `mustChangePassword` |
| `PublicRoute` | Redirige a `/dashboard` si ya hay token |
| `PlanRoute` | Extiende ProtectedRoute + verifica plan del tenant; bloquea si el módulo no está incluido |

## Alias de paths

`@/` resuelve a `src/`. Configurado en `vite.config.ts` y `tsconfig.app.json`.

## Chunking

Vite agrupa chunks manualmente (ver `vite.config.ts`):
- `vendor` — react, react-dom, react-router
- `charts` — recharts
- Cada feature → su propio chunk (lazy loading con `React.lazy`)

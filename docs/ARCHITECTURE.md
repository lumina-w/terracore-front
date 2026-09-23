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
| Hosting | Docker + nginx en el VPS de Hostinger (imagen en GHCR; CSP en el proxy del VPS) |

## Estructura de carpetas

```
src/
├── App.tsx                        # BrowserRouter + route guards + lazy loading
├── main.tsx                       # Entry point: monta <App />
├── index.css                      # Tailwind @import + reset global
├── vite-env.d.ts
│
├── components/
│   ├── animals/                   # Tarjetas resumen de animales
│   ├── billing/                   # Banner de trial, pantalla de bloqueo, cancelación
│   ├── dashboard/                 # Widgets y charts del dashboard
│   ├── Insumos/                   # Componentes propios de insumos
│   ├── layout/
│   │   ├── AppLayout.tsx          # Shell: sidebar colapsable + header
│   │   ├── FacilitySelector.tsx   # Selector de sede activa (en el header)
│   │   ├── SidebarNav.tsx         # Navegación lateral
│   │   └── PlanRoute.tsx          # Guard de plan (extiende ProtectedRoute)
│   ├── molecules/                 # InputGroup, SegmentedControl
│   ├── SaludAnimal/               # Calendario de vacunaciones
│   ├── shared/                    # PageLoader, modales, ScopeBadge, OfflineBanner
│   ├── supplies/                  # Componentes propios de suministros
│   └── ui/                        # button, checkbox, input, label, icon (primitivos)
│
├── context/
│   ├── auth-context.tsx           # AuthProvider + useAuth hook
│   ├── facility-context.tsx       # Sede activa: FacilityProvider + useActiveFacility
│   └── SyncContext.tsx            # Estado de sincronización offline
│
├── features/                      # Un folder por dominio
│   ├── animales/                  # page + service + types
│   ├── auth/                      # login, forgot-password, reset-password,
│   │                              # AcceptInvitationPage, ChangePasswordPage
│   ├── billing/                   # Suscripción: page + service (ruta: /suscripcion)
│   ├── dashboard/                 # DashboardPage
│   ├── facilities/                # Sedes: page + permissions page + service + types
│   ├── finance/                   # page con tabs + service + types (detalle por plan)
│   ├── herramientas/              # page + service + types (plan-gated)
│   ├── insumos/                   # page + service + types
│   ├── notifications/             # NotificationsPage (ruta: /actividad)
│   ├── produccion/                # page + service + types
│   ├── salud-animal/              # page + service + types
│   └── usuarios/                  # page + service + types
│
├── hooks/                         # Hooks de estado + CRUD por feature
│   ├── useAnimales.ts
│   ├── useBilling.ts              # Estado de facturación del tenant
│   ├── useDBInit.ts               # Arranque de la base local (Dexie)
│   ├── useFinance.ts              # Resumen, histórico, proveedores, compras, pérdidas
│   ├── useHerramientas.ts
│   ├── useInsumos.ts
│   ├── useFacilities.ts           # Sedes: listado + CRUD
│   ├── useFacilityPermissions.ts  # Accesos usuario-sede (solo admin)
│   ├── useModuleAccess.ts         # Verifica acceso a módulos según plan
│   ├── useNotifications.ts
│   ├── useOnlineStatus.ts         # Conectividad del navegador
│   ├── useProduccion.ts
│   ├── useRole.ts                 # Rol del usuario (admin, viewer, etc.)
│   ├── useSaludAnimal.ts
│   ├── useSync.ts                 # Ciclo de sincronización del outbox
│   ├── useTenantStatus.ts         # Estado del tenant (trial, activo, suspendido)
│   ├── useTour.ts                 # Tour guiado de la plataforma
│   ├── useTrialGuard.ts           # Lógica del período de prueba
│   └── useUsuarios.ts
│
├── lib/
│   ├── utils.ts                   # cn() — merges Tailwind clases con clsx + tailwind-merge
│   ├── dates.ts                   # Formato y cálculo de fechas
│   ├── db.ts                      # Esquema Dexie (IndexedDB) para modo offline
│   ├── offlineMutation.ts         # Escrituras optimistas contra la base local
│   ├── outbox.ts                  # Cola de mutaciones pendientes de subir
│   ├── plan.ts                    # isProfessionalOrEnterprise(), allowsCollaboratorRole()
│   ├── planRecommendation.ts      # Lógica de recomendación de plan
│   ├── seed.ts                    # Carga inicial de la base local
│   ├── sync.ts                    # Pull/push contra el API
│   └── wompi.ts                   # Integración con la pasarela de pago
│
├── pages/
│   ├── NotFound.tsx               # Página 404
│   └── reset-password.tsx
│
├── services/
│   ├── auth.ts                    # fetchWithAuth(), apiFetch(), getAuthHeader(), token mgmt
│   ├── csvActivity.ts             # Registro de actividad de import/export CSV
│   ├── exportRequest.ts           # Solicitudes de exportación
│   └── tourService.ts             # Progreso del tour guiado
│
└── test/                          # Tests con Vitest
    ├── setup.ts                   # Importa @testing-library/jest-dom
    ├── facilitiesPage.test.tsx
    ├── facilitiesService.test.ts
    ├── facilityScope.test.tsx
    ├── finance.test.tsx
    ├── importValidation.test.tsx
    ├── location.test.ts
    ├── plan.test.ts
    ├── planAccess.test.tsx
    ├── planRecommendation.test.ts
    ├── subscriptionCancel.test.tsx
    ├── trial-ui.test.tsx
    ├── useModuleAccess.test.ts
    ├── useRole.test.ts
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

El código cross-cutting vive en `shared/`, `hooks/`, `lib/` o `services/`, y ahí es
donde debe ir lo que use más de un dominio.

Los imports entre features existen y son deliberados, siempre hacia el dominio que
es dueño del dato: `produccion` y `salud-animal` leen insumos para descontar stock,
`finance` lee los tipos de producto de `produccion`, y `dashboard` usa `withFacility`
de `facilities`. Antes de añadir uno, comprueba que va en esa dirección: si dos
features se necesitan mutuamente, lo compartido no pertenece a ninguna de las dos.

## Mapeo backend ↔ frontend

Los servicios incluyen funciones `fromBackend()` / `toBackend()` para traducir entre snake_case del API Django y camelCase del frontend.

## State management

Sin librería de estado global (sin Redux/Zustand). El estado vive en:
1. `AuthContext` — sesión del usuario (token, rol, plan, mustChangePassword)
2. `FacilityContext` — sede activa; `facilityId === null` significa consolidado
3. `SyncContext` — estado de la sincronización offline (pendientes, última subida)
4. Hooks por feature — `{ data, loading, error, create, update, remove }`
5. Estado local en componentes — formularios, modales, filtros

## Routing

Toda la definición de rutas está en `App.tsx`. Tres tipos de guard:

| Guard | Comportamiento |
|-------|---------------|
| `ProtectedRoute` | Redirige a `/ingresar` si no hay token; redirige a `/cambiar-clave` si `mustChangePassword` |
| `PublicRoute` | Redirige a `/panel` si ya hay token |
| `PlanRoute` | Extiende ProtectedRoute + verifica plan del tenant; bloquea si el módulo no está incluido |

## Alias de paths

`@/` resuelve a `src/`. Configurado en `vite.config.ts` y `tsconfig.app.json`.

## Chunking

Vite agrupa chunks manualmente (ver `vite.config.ts`):
- `vendor` — react, react-dom, react-router
- `charts` — recharts
- Cada feature → su propio chunk (lazy loading con `React.lazy`)

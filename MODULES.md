# Module Reference

Each feature module follows the same structure: a page component in `src/features/<name>/`, a service file with fetch functions, a types file with frontend and backend interfaces, and a custom hook in `src/hooks/`.

---

## Auth

**Location:** `src/features/auth/`, `src/services/auth.ts`, `src/context/auth-context.tsx`, `src/pages/reset-password.tsx`

### What it does

Provides login, registration (with email confirmation step), forgot-password, reset-password, and logout. Also exports helpers used by every other module to attach auth headers to fetch calls.

### TypeScript Types

```ts
// src/services/auth.ts
class AuthError extends Error {
  readonly status: number
}
```

No dedicated types file — all service functions return plain objects typed inline.

### Service Functions (`src/services/auth.ts`)

```ts
loginUser(email: string, password: string): Promise<{ access: string; refresh: string }>
registerUser(fullName: string, email: string, password: string, tenantName: string, licenseCode?: string): Promise<{ detail: string }>
confirmEmail(email: string, code: string): Promise<{ access: string; refresh: string }>
googleLoginUser(idToken: string): Promise<{ access: string; refresh: string }>
forgotPasswordUser(email: string): Promise<{ detail: string }>
resetPassword(token: string, newPassword: string): Promise<{ detail: string }>
logoutUser(): Promise<void>
saveTokens(access: string, refresh: string): void
getStoredToken(): string | null
clearTokens(): void
getAuthHeader(): { Authorization: string } | Record<string, never>
```

### Context (`src/context/auth-context.tsx`)

```ts
interface AuthContextValue {
  token: string | null
  login: (access: string, refresh: string) => void
  logout: () => Promise<void>
}

// Hook
useAuth(): AuthContextValue
```

### UI Features

- Split-panel layout: dark form on the left, photo mosaic on the right (hidden below `lg` breakpoint)
- Login / signup tab switcher with animated pill indicator
- Password strength checklist shown live during signup (10+ chars, uppercase, lowercase, symbol)
- Optional license code field in signup; hint explains free 30-day trial if omitted
- Email confirmation step (6-digit code) shown after successful registration
- Forgot-password embedded as a sub-view within the login panel; calls `ForgotPasswordForm`
- `ResetPasswordPage` (`/reset-password?token=`) is a standalone page that reads the token from the URL query string

---

## Dashboard

**Location:** `src/features/dashboard/dashboard-page.tsx`

### What it does

Overview page with KPI cards and charts drawn from live backend data.

### TypeScript Types (local to page)

```ts
interface DashboardMetrics {
  animals_active: number
  animals_this_month: number
  supplies_low_stock: number
  vaccines_expired: number
  vaccines_due_soon: number
  production_this_month: Record<string, number>
  production_last_month: Record<string, number>
}
```

### Service Functions

No separate service file. The page component fetches five endpoints directly using `getAuthHeader()` and `VITE_API_URL`.

### UI Features

- 6 KPI cards in a responsive grid (1 col → 2 col → 3 col)
- Area chart (Recharts): production volume for the last 6 months, built from raw batch data
- Donut chart (Recharts): animal type distribution with center label showing total count
- Bar chart (Recharts): "lots with supply consumption" — always empty (`barData = []`), chart renders an empty state
- Upcoming vaccines widget: top 6 `is_due_soon` records
- Low-stock supplies widget: supplies where `is_low_stock` is true, color-coded (critical vs. warning)
- Recent activity widget: always empty (`actividades = []`)

---

## Animales

**Location:** `src/features/animales/`

### What it does

CRUD for the farm's animal registry. Each animal has a type, breed, weight, health status, and location.

### TypeScript Types (`types.ts`)

```ts
type BackendAnimal = {
  id: string              // UUID
  code: string
  name: string
  type: 'bovino' | 'porcino' | 'ovino' | 'caprino' | 'equino' | 'avicola' | 'otro'
  breed: string
  birth_date: string | null
  weight_kg: string | null
  health_status: 'sano' | 'enfermo' | 'en_tratamiento' | 'cuarentena' | 'fallecido'
  location: string
}

type Animal = {
  _uuid: string           // backend UUID, used for PATCH/DELETE
  id: string              // code (display)
  nombre: string
  tipo: 'Bovino' | 'Porcino' | 'Ovino' | 'Caprino' | 'Equino' | 'Avícola' | 'Otro'
  raza: string
  nacimiento: string
  peso: number
  salud: 'Saludable' | 'En tratamiento' | 'Enfermo' | 'Cuarentena' | 'Fallecido'
  ubicacion: string
}
```

### Service Functions (`animalesService.ts`)

```ts
fromBackend(b: BackendAnimal): Animal
toBackend(a: Partial<Animal>): Record<string, unknown>
getAnimales(): Promise<Animal[]>
createAnimal(a: Animal): Promise<Animal>
updateAnimal(a: Animal): Promise<Animal>   // PATCH by _uuid
deleteAnimal(uuid: string): Promise<void>
```

### Hook API (`useAnimales`)

```ts
useAnimales(): {
  animals: Animal[]
  loading: boolean
  error: string | null
  refetch: () => Promise<void>
  create: (a: Animal) => Promise<void>
  update: (a: Animal) => Promise<void>
  remove: (uuid: string) => Promise<void>
}
```

All mutations call `refetch()` after success to keep the list in sync.

### UI Features

- Global search bar (matches ID, name, type, breed, health, location, date, weight)
- Quick-filter selects: animal type, health status
- Per-column sort (clickable `ThSortable` headers with asc/desc indicators)
- Per-column filter popovers: text (ID, name, breed, birth date), multi-checkbox (type, health, location), range (weight in kg)
- Responsive layout: card list on mobile, full table on `md+`
- CSV export of currently filtered rows (respects `canExport` from `useRole`)
- "Importar CSV" button is rendered but shows a "próximamente" toast — the `ImportCSVModal` component is implemented in the file but not reachable via the UI
- Create/edit modal (slide-in panel): fields for ID, name, type, breed, birth date, weight, health status, location
- Delete confirmation modal
- Toast notifications for success/error (2.4 s auto-dismiss)
- Role-gated: create and edit require `canWrite`; delete requires `canDelete`

---

## Insumos

**Location:** `src/features/insumos/`

### What it does

CRUD for farm supplies (inventory items). Tracks quantity, minimum threshold, unit, supplier, and last purchase date. Computes a client-side stock level.

### TypeScript Types (`types.ts`)

```ts
interface BackendSupply {
  id: string
  code: string
  name: string
  category: 'alimento' | 'medicamento' | 'vacuna' | 'fertilizante' | 'pesticida'
           | 'combustible' | 'forraje' | 'semillas' | 'limpieza' | 'suplementos' | 'otro'
  quantity: string
  min_quantity: string
  unit: string
  supplier: string
  last_purchase: string | null
  is_low_stock: boolean
}

interface Insumo {
  _uuid: string
  id: string
  nombre: string
  categoria: 'Alimento' | 'Medicamento' | 'Vacuna' | 'Fertilizante' | 'Pesticida'
           | 'Combustible' | 'Forraje' | 'Semillas' | 'Limpieza' | 'Suplementos' | 'Otro'
  cantidad: number
  minimo: number
  unidad: string
  proveedor: string
  ultimaCompra: string
}
```

### Service Functions (`insumosService.ts`)

```ts
fromBackend(b: BackendSupply): Insumo
toBackend(i: Partial<Insumo>): Record<string, unknown>
getInsumos(): Promise<Insumo[]>
createInsumo(i: Insumo): Promise<Insumo>
updateInsumo(i: Insumo): Promise<Insumo>
deleteInsumo(uuid: string): Promise<void>
```

### Hook API (`useInsumos`)

```ts
useInsumos(): {
  insumos: Insumo[]
  loading: boolean
  error: string | null
  refetch: () => Promise<void>
  create: (i: Insumo) => Promise<void>
  update: (i: Insumo) => Promise<void>
  remove: (uuid: string) => Promise<void>
}
```

### UI Features

- Stock level (`OK`, `Bajo`, `Crítico`) computed client-side: `Crítico` when `cantidad <= minimo`, `Bajo` when `cantidad <= minimo * 1.5`
- Segmented control to filter by stock level
- Per-column filters and sort (same pattern as Animales)
- Date-range filter for `ultimaCompra`
- CSV export
- Stock-adjust modal state (`{ kind: 'stock' }`) declared in the modal state union
- Role-gated create/edit/delete buttons

---

## Herramientas

**Location:** `src/features/herramientas/`

### What it does

CRUD for farm tools and equipment. Tracks condition, last maintenance date, and notes.

### TypeScript Types (`types.ts`)

```ts
type Condicion = 'Bueno' | 'Regular' | 'En mantenimiento' | 'Fuera de servicio'

interface BackendTool {
  id: string
  code: string
  name: string
  condition: 'bueno' | 'regular' | 'en_mantenimiento' | 'fuera_de_servicio'
  last_maintenance: string | null
  notes: string
}

interface Herramienta {
  _uuid: string
  id: string
  nombre: string
  condicion: Condicion
  ultimoMantenimiento: string
  notas: string
}
```

### Service Functions (`herramientasService.ts`)

```ts
fromBackend(b: BackendTool): Herramienta
toBackend(h: Partial<Herramienta>): Record<string, unknown>
getHerramientas(): Promise<Herramienta[]>
createHerramienta(h: Herramienta): Promise<Herramienta>
updateHerramienta(h: Herramienta): Promise<Herramienta>
deleteHerramienta(uuid: string): Promise<void>
```

### Hook API (`useHerramientas`)

```ts
useHerramientas(): {
  herramientas: Herramienta[]
  loading: boolean
  error: string | null
  refetch: () => Promise<void>
  create: (h: Herramienta) => Promise<void>
  update: (h: Herramienta) => Promise<void>
  remove: (uuid: string) => Promise<void>
}
```

### UI Features

- Condition filter (multi-select or segmented)
- Date-range filter for `ultimoMantenimiento`
- Per-column sort
- CSV export (columns: ID, Nombre, Condicion, UltimoMantenimiento, Notas)
- Create/edit/delete modals
- Role-gated actions

---

## Produccion

**Location:** `src/features/produccion/`

### What it does

CRUD for production batches. Each batch records the product type, quantity, unit, supplies consumed, responsible person, hours worked, cost, and notes.

### TypeScript Types (`types.ts`)

```ts
type SupplyItem = {
  name: string
  quantity: number
  unit: string
}

type BackendBatch = {
  id: string
  batch_code: string
  date: string
  product_type: 'leche' | 'huevo' | 'cultivo' | 'carne' | 'queso'
              | 'miel' | 'lana' | 'frutas' | 'hortalizas' | 'cafe' | 'otro'
  quantity: string
  unit: string
  supplies_used: SupplyItem[]
  responsible: string
  hours_worked: string | null
  cost: string | null
  notes: string
}

type LoteProd = {
  _uuid: string
  id: string          // batch_code
  fecha: string
  producto: string    // display name of product_type
  cantidad: number
  unidad: string
  suppliesUsed: SupplyItem[]
  responsable: string
  horas: number | null
  costo: number | null
  notas: string
}
```

### Service Functions (`produccionService.ts`)

```ts
fromBackend(b: BackendBatch): LoteProd
toBackend(l: Partial<LoteProd>): Record<string, unknown>
getLotes(): Promise<LoteProd[]>
createLote(l: LoteProd): Promise<LoteProd>
updateLote(l: LoteProd): Promise<LoteProd>
deleteLote(uuid: string): Promise<void>
```

### Hook API (`useProduccion`)

```ts
useProduccion(): {
  lotes: LoteProd[]
  loading: boolean
  error: string | null
  refetch: () => Promise<void>
  create: (l: LoteProd) => Promise<void>
  update: (l: LoteProd) => Promise<void>
  remove: (uuid: string) => Promise<void>
}
```

### UI Features

- In-page charts (inline SVG/canvas, not Recharts): stacked bar by product, donut by product share, month-vs-month comparison table
- Responsable selector populated from `GET /api/v1/auth/users/` (fetched inline in the page component)
- Dynamic `suppliesUsed` list in the create/edit form (add/remove rows with name, quantity, unit)
- Date-range, product-type, and quantity-range filters
- Per-column sort
- CSV export (columns: Lote, Fecha, Producto, Cantidad, Unidad, Insumos, Responsable, Horas, Costo, Notas)
- Product type has default unit mapping (e.g. Leche → L, all others → kg)

---

## Salud Animal

**Location:** `src/features/salud-animal/`

### What it does

Manages vaccine/treatment records linked to animals. Cross-references the animals list and the users list (for veterinarian selection).

### TypeScript Types (`types.ts`)

```ts
type BackendVaccineRecord = {
  id: string
  code: string
  animal: string        // animal UUID
  vaccine_name: string
  applied_at: string
  expires_at: string
  responsible: string
  result: 'exitoso' | 'reaccion' | 'pendiente'
  dose: string | null
  unit: string
  is_expired: boolean
  is_due_soon: boolean
}

type AnimalSimple = {
  _uuid: string
  id: string            // code
  nombre: string
  especie: string
  estado: string        // mapped health_status
}

type VacunaRecord = {
  _uuid: string
  id: string            // code
  animalId: string      // animal UUID
  vacuna: string
  aplicada: string
  dosis: number
  unidad: string
  veterinario: string
  proxima: string       // expires_at
  resultado: 'exitoso' | 'reacción' | 'pendiente'
}
```

### Service Functions (`saludService.ts`)

```ts
animalFromBackend(b: Record<string, unknown>): AnimalSimple
fromBackend(b: BackendVaccineRecord): VacunaRecord
toBackend(v: Partial<VacunaRecord>): Record<string, unknown>
getAnimalesSalud(): Promise<AnimalSimple[]>    // GET /api/v1/animals/
getVacunas(): Promise<VacunaRecord[]>          // GET /api/v1/health/vaccines/
createVacuna(v: VacunaRecord): Promise<VacunaRecord>
updateVacuna(v: VacunaRecord): Promise<VacunaRecord>
deleteVacuna(uuid: string): Promise<void>
```

### Hook API (`useSaludAnimal`)

```ts
useSaludAnimal(): {
  vacunas: VacunaRecord[]
  animales: AnimalSimple[]
  vets: Usuario[]           // usuarios with rol === 'Colaborador'
  loading: boolean
  error: string | null
  refetch: () => Promise<void>
  create: (v: VacunaRecord) => Promise<void>
  update: (v: VacunaRecord) => Promise<void>
  remove: (uuid: string) => Promise<void>
}
```

`refetch` fetches all three data sources (`getVacunas`, `getAnimalesSalud`, `getUsuarios`) in parallel via `Promise.all`.

### UI Features

- Three tabs: **Alertas** (expiring within 14 days or already expired), **Historial** (full filterable table), **Por animal** (grouped by animal)
- Alertas tab shows urgency badge (expired vs. due-soon) with days remaining
- Animal selector in create/edit form is a searchable dropdown over the animals list
- Veterinarian field populated from the `vets` list (users with `rol === 'Colaborador'`)
- Preset vaccine name list (14 common vaccines) plus free-text option
- Dose, unit (ml/cc/ui/g), result status fields
- Role-gated create/edit/delete

---

## Usuarios

**Location:** `src/features/usuarios/`

### What it does

Manages the team that has access to the platform. Visible and actionable only by admins. Also provides the shared `ProfileModal` for the logged-in user to edit their own profile.

### TypeScript Types (`types.ts`)

```ts
type BackendUser = {
  id: string
  code: string
  full_name: string
  email: string
  role: 'admin' | 'operator' | 'readonly'
  phone: string
  is_active: boolean
  date_joined: string
  last_login: string | null
}

type Usuario = {
  _uuid: string
  id: string
  nombre: string
  rol: 'Administrador' | 'Operario' | 'Colaborador'
  correo: string
  telefono: string
  activo: boolean
  ultimoAcceso: string
  ingreso: string
}
```

### Service Functions (`usuariosService.ts`)

```ts
fromBackend(b: BackendUser): Usuario
getUsuarios(): Promise<Usuario[]>
getMe(): Promise<Usuario>
updateMe(u: Partial<Usuario>): Promise<Usuario>
changePassword(currentPassword: string, newPassword: string): Promise<void>
inviteUsuario(u: Usuario): Promise<Usuario>
updateUsuario(u: Usuario): Promise<Usuario>
deleteUsuario(uuid: string): Promise<void>
sendResetPassword(uuid: string): Promise<void>
```

### Hook API (`useUsuarios`)

```ts
useUsuarios(): {
  usuarios: Usuario[]
  loading: boolean
  error: string | null
  refetch: () => Promise<void>
  invite: (u: Usuario) => Promise<void>
  update: (u: Usuario) => Promise<void>
  remove: (uuid: string) => Promise<void>
}
```

Unlike other hooks, `useUsuarios` applies optimistic local state updates (`setUsuarios` directly) rather than calling `refetch` after each mutation.

### UI Features

- KPI strip: clickable chips for total, Administradores, Operarios, Colaboradores count (act as quick-filters)
- Search bar (matches ID, name, role, email, phone)
- Filter selects: role, active/inactive
- Per-column sort (name, role, activo, ultimoAcceso, ingreso)
- Responsive: card list on mobile, table on `md+`
- Row action menu (three-dot button): edit, change role, reset password, toggle active, delete
- Invite modal: sends email with access instructions; auto-generates next `USR-XXX` ID
- Change-role modal: radio-card UI showing all three roles with descriptions
- Profile modal (self-service): "Información personal" tab updates name/email/phone; "Contraseña" tab changes password; "Cambiar foto" and "Quitar" buttons are rendered but not wired
- Inactive users displayed at 60% opacity

---

## Shared Hooks

### `useRole` (`src/hooks/useRole.ts`)

Decodes the JWT access token from `localStorage` without network call.

```ts
useRole(): {
  role: 'admin' | 'operator' | 'readonly'
  isAdmin: boolean
  canWrite: boolean    // admin or operator
  canDelete: boolean   // admin only
  canExport: boolean   // not readonly
}
```

### `useTenantStatus` (`src/hooks/useTenantStatus.ts`)

```ts
type TenantStatus = {
  plan: string
  is_trial: boolean
  trial_ends_at: string | null
  trial_expired: boolean
  days_remaining: number | null
  active: boolean
}

useTenantStatus(): TenantStatus | null
```

Fetches `GET /api/v1/billing/status/` once on mount. Returns `null` until the response arrives.

---

## Shared Components

### `AppLayout` (`src/components/layout/AppLayout.tsx`)

Shell component wrapping every protected page. Props:

```ts
interface AppLayoutProps {
  children: React.ReactNode
  activeNav?: string   // key matching a SidebarNav item, default 'dashboard'
}
```

Renders `SidebarNav`, a top header bar (notifications bell, sidebar toggle), `TrialBanner`, and the main content area. When `trial_expired` is true it renders a full-screen lock overlay over main content.

### `SidebarNav` (`src/components/layout/SidebarNav.tsx`)

Navigation groups:

| Group | Items |
|---|---|
| General | Dashboard |
| Inventario | Animales, Insumos, Herramientas |
| Operaciones | Producción, Salud Animal |
| Administración | Usuarios (admin only) |

Supports expand/collapse on `md+` breakpoint. State persisted to `localStorage` as `tc_sidebar_expanded`. Fetches `GET /api/v1/auth/users/me/` to display the logged-in user's name, role label, and tenant name.

### `TrialBanner` (`src/components/shared/TrialBanner.tsx`)

Shown in `AppLayout` when `is_trial && !trial_expired`. Dismissible when `days_remaining > 7`. Turns orange when `days_remaining <= 7` and is not dismissible.

### `ActivateLicenseModal` (`src/components/shared/ActivateLicenseModal.tsx`)

Modal to enter a license code. Calls `POST /api/v1/billing/activate/`. On success triggers `window.location.reload()`.

### `ProfileModal` (`src/components/shared/ProfileModal.tsx`)

Two-tab modal for editing the current user's own profile (name, email, phone) and changing their password. Uses `getMe`, `updateMe`, and `changePassword` from `usuariosService`.

### `PageLoader` (`src/components/shared/PageLoader.tsx`)

Full-screen loading overlay with two concentric spinning rings (primary green + accent orange). Controlled by `visible: boolean` prop.

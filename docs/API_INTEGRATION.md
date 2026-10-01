# Integración con el API — TerraCore Frontend

## Base URL

```
VITE_API_URL=https://terracoreapp.co/api/v1   # producción
```

En desarrollo, Vite hace proxy de `/api/*` → `http://127.0.0.1:8000` (ver `vite.config.ts`). No se usa `VITE_API_URL` en dev.

## Autenticación

JWT. Tokens siempre en `localStorage` (la sesión es persistente, sin "Recordarme"; una sesión que un build anterior dejó en `sessionStorage` se mueve a `localStorage` al leerla):

| Key          | Contenido             |
| ------------ | --------------------- |
| `tc_access`  | JWT de corta duración |
| `tc_refresh` | Token de refresh      |

### Flujo de refresh automático

`fetchWithAuth()` en `src/services/auth.ts`:

1. Llama al endpoint con `Authorization: Bearer <tc_access>`
2. Si la respuesta es `401`, intenta renovar con `/auth/refresh/`
3. Si el refresh tiene éxito → reintenta la llamada original
4. Si el refresh falla → limpia tokens + redirige a `/ingresar`

### Cuenta inactiva (`403 tenant_inactive`)

Si el backend responde `403` con `"code": "tenant_inactive"` (tenant con `active=False`),
`fetchWithAuth()` lo marca en `src/lib/tenantInactive.ts` y `TenantInactiveScreen` (montada
en `App.tsx`) muestra una sola pantalla que explica la situación y ofrece activar una
licencia (solo admin), escribir al equipo o cerrar sesión. La respuesta se devuelve intacta
al llamador y el `403` no dispara refresh. La marca se limpia al cerrar sesión o iniciar otra.

### Prueba vencida sin plan (solo lectura)

La prueba corre desde el alta (`trial_ends_at` = alta + 14 días). Si vence sin tarjeta ni
licencia, la cuenta sigue `active=true` con `billing_status: "trial"`: el backend contesta
`200` a las lecturas y `403` con `billing_status: "trial"` a las escrituras
(`TrialExpiredMiddleware`). El frontend no la trata como cuenta inactiva: `isTrialReadOnly()`
(`src/lib/trial.ts`) reconoce el estado y lo usan `useTrialGuard` (bloquea las escrituras en
pantalla con el modal "Plan requerido" en vez de encolarlas), `TrialBanner` y `AppLayout`.
Al admin le muestran un aviso con "Agregar tarjeta" hacia `/suscripcion` y los datos siguen a
la vista; la pantalla completa "TRIAL EXPIRADO" queda solo para lo que no se puede leer.

## Funciones principales en `src/services/auth.ts`

| Función                                  | Qué hace                                                                                       |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `getAuthHeader()`                        | Retorna `{ Authorization: "Bearer <token>" }` o `{}`                                           |
| `fetchWithAuth(url, init?)`              | `fetch` con Bearer token + refresh automático en 401 + aviso de `tenant_inactive`              |
| `fetchAllPages<T>(url)`                  | Recorre un listado paginado con `fetchWithAuth` y devuelve todas las filas                     |
| `refreshAccessToken()`                   | Canjea el refresh token por un par nuevo; `true` si lo logró                                   |
| `saveTokens(access, refresh)`            | Persiste tokens en localStorage                                                                |
| `refreshSessionIfDue()`                  | Renueva la sesión en segundo plano si el access venció, está por vencer o pasó un día          |
| `clearTokens()`                          | Elimina tokens de ambos storages                                                               |
| `getStoredToken()`                       | Lee `tc_access` de localStorage                                                                |
| `loginUser(email, password)`             | POST `/auth/login/`                                                                            |
| `registerUser(...)`                      | POST `/auth/register/`                                                                         |
| `confirmEmail(email, code)`              | POST `/auth/confirm-email/`                                                                    |
| `forgotPasswordUser(email)`              | POST `/auth/forgot-password/`                                                                  |
| `resetPassword(token, newPassword)`      | POST `/auth/reset-password/`                                                                   |
| `changePassword(oldPw, newPw)`           | POST `/auth/users/me/change-password/`                                                         |
| `activateLicenseWithToken(access, code)` | POST `/billing/activate/` con un access token que aún no está guardado (onboarding con Google) |
| `logoutUser()`                           | POST `/auth/logout/` con el refresh token + limpia tokens y la base offline                    |

Dos precisiones que ya no son función suelta:

- **Invitaciones.** No existe `acceptInvitation()` ni un endpoint `/auth/accept-invitation/`.
  El correo de invitación enlaza a `/reset-password?token=...` y la persona crea su clave con
  el mismo `resetPassword()`; `/aceptar-invitacion` solo reenvía ahí cualquier enlace viejo.
- **Cerrar sesión.** Los componentes llaman a `logout()` de `useAuth()`, no a `logoutUser()`:
  el contexto ya lo invoca y además reinicia la sesión en memoria. Llamar a las dos ejecutaba
  el cierre dos veces.

## Patrón de un servicio de feature

Todos los servicios de features siguen el mismo patrón (sin Axios — `fetch` puro):

El `BASE` es una ruta relativa con el prefijo `/api/v1`, no `VITE_API_URL`: en dev la
resuelve el proxy de Vite y en producción el reverse proxy, así que el mismo string
sirve en ambos entornos. El segmento conserva el nombre del backend en inglés
(`/animals`, `/facilities`), que no tiene relación con la ruta en español que se ve en
la barra de direcciones.

```ts
// src/features/animales/animalesService.ts
import { fetchWithAuth } from '@/services/auth'

const BASE = '/api/v1/animals'

export async function getAnimales(): Promise<Animal[]> {
  const res = await fetchWithAuth(`${BASE}/`)
  if (!res.ok) throw new Error('Error al cargar animales')
  const data = await res.json()
  return data.map(fromBackend)
}

export async function createAnimal(payload: AnimalForm): Promise<Animal> {
  const res = await fetchWithAuth(`${BASE}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toBackend(payload)),
  })
  if (!res.ok) throw new Error('Error al crear animal')
  return fromBackend(await res.json())
}
```

## Filtrado por sede

Los endpoints que el backend sabe acotar a una sede aceptan `?facility=<id>`. Se añade
con `withFacility()` de `src/features/facilities/facilitiesService.ts`, que deja la url
intacta cuando no hay sede activa, y eso es justamente lo que pide la vista consolidada:

```ts
fetchWithAuth(withFacility('/api/v1/dashboard/', facilityId))
```

No todos los endpoints lo aceptan. `/finance/statements/` responde 400, porque el
histórico se persiste a nivel de empresa. `/finance/suppliers/` lo ignora a propósito:
un proveedor se contrata a nivel de empresa y se le compra desde cualquier sede, así que
`Supplier` no tiene columna de sede. Antes de añadir el parámetro a una llamada nueva,
comprueba en el backend que su `get_queryset` filtra por `facility`: si lo ignora,
devolverá todas las sedes y ese es el caso peligroso, porque parece haber funcionado.

Las listas offline (animales, insumos, herramientas, producción, cultivos y los registros
de finanzas: compras y pérdidas) no pasan por aquí: se pintan desde Dexie y recortan las
filas con `scopedToFacility()`. El detalle está en la sección "Active facility" de
`CLAUDE.md`. `withFacility()` queda para lo que todavía se lee del API: el resumen y la
rentabilidad de finanzas cuando hay conexión (sin ella se calculan desde Dexie, ver
"Offline" en `docs/ARCHITECTURE.md`).

## Tipo de operación

`/api/v1/billing/status/` devuelve `operation_type` (`ganadera`, `agricola` o `mixta`,
por defecto `mixta`) además de los datos de facturación. Vive en ese endpoint porque es
la petición que el cliente ya hace antes de pintar el menú, y una segunda solo lo
retrasaría.

Se cambia con un `PATCH` al mismo endpoint, solo para admin:

```ts
fetchWithAuth('/api/v1/billing/status/', {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ operation_type: 'agricola' }),
})
```

Responde `{ operation_type }` en éxito, 403 si quien pide no es admin y 400 con `detail`
si el valor no es uno de los tres. `updateOperationType()` en `useBilling` actualiza la
fila en memoria con la respuesta, así que el sidebar reacciona sin una segunda vuelta.

Este eje decide qué módulos existen y es independiente del plan: ver "Two independent
gating axes" en `CLAUDE.md`.

## Filtrado de producción por mitad del negocio

`/api/v1/production/` acepta `?category_group=ganaderia|cultivos`. Omitirlo devuelve el
consolidado, que es como respondía siempre.

El frontend **no usa ese parámetro**: Producción se pinta desde Dexie, así que no hay
url donde colgarlo. El corte se hace local con `isInCategoryGroup()` de
`src/features/produccion/types.ts`, que reproduce el mapa `CATEGORY_GROUPS` de
`backend/production/models.py`. Si esa tabla cambia en el backend, hay que cambiarla
aquí a mano: son dos copias, no una fuente compartida.

`otro` pertenece a las dos mitades a propósito, igual que en el backend: es el cajón de
sastre y esconderlo de un lado dejaría lotes fuera de todo listado filtrado.

## Mapeo snake_case ↔ camelCase

El API Django usa `snake_case`. El frontend usa `camelCase`. Cada servicio incluye:

```ts
function fromBackend(raw: BackendAnimal): Animal {
  return {
    id: raw.id,
    nombreComun: raw.nombre_comun,
    fechaNacimiento: raw.fecha_nacimiento,
    // ...
  }
}

function toBackend(animal: AnimalForm): Partial<BackendAnimal> {
  return {
    nombre_comun: animal.nombreComun,
    fecha_nacimiento: animal.fechaNacimiento,
    // ...
  }
}
```

## Manejo de errores

| Status    | Comportamiento                                          |
| --------- | ------------------------------------------------------- |
| `401`     | `fetchWithAuth` intenta refresh; si falla → `/ingresar` |
| `403`     | El componente muestra mensaje de acceso denegado        |
| `4xx`     | El hook captura el error y lo expone en `error` state   |
| `5xx`     | Mismo que 4xx; mensaje genérico al usuario              |
| red caída | `catch` en `fetchWithAuth`; `AuthError` con status `0`  |

## Hooks de estado (patrón CRUD)

Cada feature tiene un hook en `src/hooks/use<Feature>.ts`:

```ts
const { data, loading, error, create, update, remove } = useAnimales()
```

El hook llama al servicio y gestiona el estado local sin librería global de estado.

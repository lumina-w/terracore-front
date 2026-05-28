# Integración con el API — TerraCore Frontend

## Base URL

```
VITE_API_URL=https://terracoreapp.co/api/v1   # producción
```

En desarrollo, Vite hace proxy de `/api/*` → `http://192.168.25.239:8000` (ver `vite.config.ts`). No se usa `VITE_API_URL` en dev.

## Autenticación

JWT. Tokens almacenados en `localStorage` (o `sessionStorage` si el usuario no marcó "recordarme"):

| Key | Contenido |
|-----|-----------|
| `tc_access` | JWT de corta duración |
| `tc_refresh` | Token de refresh |

### Flujo de refresh automático

`fetchWithAuth()` en `src/services/auth.ts`:
1. Llama al endpoint con `Authorization: Bearer <tc_access>`
2. Si la respuesta es `401`, intenta renovar con `/auth/refresh/`
3. Si el refresh tiene éxito → reintenta la llamada original
4. Si el refresh falla → limpia tokens + redirige a `/login`

## Funciones principales en `src/services/auth.ts`

| Función | Qué hace |
|---------|---------|
| `getAuthHeader()` | Retorna `{ Authorization: "Bearer <token>" }` o `{}` |
| `fetchWithAuth(url, init?)` | `fetch` con Bearer token + refresh automático en 401 |
| `apiFetch(input, init?)` | Alias alternativo con la misma lógica |
| `saveTokens(access, refresh, remember?)` | Persiste tokens en localStorage o sessionStorage |
| `clearTokens()` | Elimina tokens de ambos storages |
| `getStoredToken()` | Lee `tc_access` de localStorage o sessionStorage |
| `loginUser(email, password)` | POST `/auth/login/` |
| `registerUser(...)` | POST `/auth/register/` |
| `googleLoginUser(idToken)` | POST `/auth/google/` |
| `forgotPasswordUser(email)` | POST `/auth/forgot-password/` |
| `resetPassword(token, newPassword)` | POST `/auth/reset-password/` |
| `acceptInvitation(token, password)` | POST `/auth/accept-invitation/` |
| `changePassword(oldPw, newPw)` | POST `/auth/users/me/change-password/` |
| `logoutUser()` | POST `/auth/logout/` + limpia tokens |

## Patrón de un servicio de feature

Todos los servicios de features siguen el mismo patrón (sin Axios — `fetch` puro):

```ts
// src/features/animales/animalesService.ts
import { fetchWithAuth } from '@/services/auth'

const BASE = `${import.meta.env.VITE_API_URL}/animales`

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

| Status | Comportamiento |
|--------|---------------|
| `401` | `fetchWithAuth` intenta refresh; si falla → `/login` |
| `403` | El componente muestra mensaje de acceso denegado |
| `4xx` | El hook captura el error y lo expone en `error` state |
| `5xx` | Mismo que 4xx; mensaje genérico al usuario |
| red caída | `catch` en `fetchWithAuth`; `AuthError` con status `0` |

## Hooks de estado (patrón CRUD)

Cada feature tiene un hook en `src/hooks/use<Feature>.ts`:

```ts
const { data, loading, error, create, update, remove } = useAnimales()
```

El hook llama al servicio y gestiona el estado local sin librería global de estado.

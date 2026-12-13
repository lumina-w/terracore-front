# Integración con el API — TerraCore Frontend

Última actualización: 2026-10-04

## Base URL

```
VITE_API_URL=https://terracoreapp.co/api/v1   # producción
```

En desarrollo, Vite hace proxy de `/api/*` → `http://terracore-back.localhost:8003` (ver `vite.config.ts`). No se usa `VITE_API_URL` en dev.

## Autenticación

JWT. Tokens siempre en `localStorage` (la sesión es persistente, sin "Recordarme"; una sesión que un build anterior dejó en `sessionStorage` se mueve a `localStorage` al leerla):

| Key          | Contenido             |
| ------------ | --------------------- |
| `tc_access`  | JWT de corta duración |
| `tc_refresh` | Marcador `cookie`: el refresh es una cookie HttpOnly |

### Flujo de refresh automático

`fetchWithAuth()` en `src/services/auth.ts`:

1. Llama al endpoint con `Authorization: Bearer <tc_access>`
2. Si la respuesta es `401`, intenta renovar con `/auth/refresh/`
3. Si el refresh tiene éxito → reintenta la llamada original
4. Si el refresh falla → limpia tokens + redirige a `/ingresar`

### Cambio de contraseña y sesiones

El backend cierra las sesiones del usuario cuando cambia la contraseña
(`terracore-back`, `docs/API.md § Cambio de contraseña y sesiones`):

- **Restablecerla** con el enlace del correo (`resetPassword()`) cierra todas. La respuesta no
  trae tokens: la persona entra de nuevo con la contraseña nueva.
- **Cambiarla** con sesión iniciada (`changePassword()`) cierra todas, también la de la
  petición, y la respuesta trae `access` y `refresh` para este dispositivo. `changePassword()`
  los guarda con `saveTokens()` antes de devolver, así que `ProfileModal` y `/cambiar-clave` no
  hacen nada más. Un backend anterior responde sin tokens y no cierra nada: se conserva el par
  guardado.
- El cambio no se encola nunca (necesita conexión), así que no existe una repetición posterior
  que tenga que guardar tokens.
- **En los demás dispositivos** la siguiente petición recibe `401` y el refresh se rechaza: es
  el paso 4 de arriba. Ese camino no borra la base local (solo lo hacen `logoutUser()` y entrar
  con otra cuenta): la bandeja de salida y la cola de acciones quedan como estaban y se
  sincronizan cuando la misma cuenta vuelve a entrar.
- Mientras el cambio de este dispositivo está en vuelo, un refresh rechazado no cierra la
  sesión: el servidor ya cerró el par anterior y la respuesta con el nuevo aún no llega.

### Aceptación de los Términos

El backend guarda cuándo aceptó cada cuenta los Términos y la Política de privacidad, y qué
versión (`terracore-back`, `docs/API.md § Aceptación de los Términos`). La casilla es siempre
`TermsLabel` (`src/features/auth/terms-label.tsx`).

| Dónde                             | Petición                                                     | Sin la aceptación                                                      |
| --------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Registro con correo               | `POST /auth/register/` con `accept_terms: true`              | `400` con `errors.accept_terms`                                        |
| Google, correo sin cuenta         | `POST /auth/google/` con `accept_terms: true`                | `400` con `code: "terms_required"`; no se crea nada                    |
| Google, cuenta que ya existe      | `POST /auth/google/` (no necesita `accept_terms`)            | Entra igual                                                            |
| Cuenta sin aceptación (al entrar) | `POST /auth/users/me/accept-terms/` con `accept_terms: true` | `GET /auth/users/me/` sigue diciendo `terms_acceptance_required: true` |

- **Google en dos pasos.** La primera petición no manda `accept_terms`. Si responde
  `terms_required`, `login-page.tsx` muestra la casilla en un `DialogCard` y repite la petición
  con el mismo token de Google (se guarda solo en memoria; sirve hasta que vence, alrededor de
  una hora) y `accept_terms: true`. "Cancelar" no manda nada más: no queda ninguna cuenta. Si
  el token venció entre las dos peticiones, el paso se cierra con un mensaje y la persona
  vuelve a pulsar Google.
- **Cuentas sin aceptación** (anteriores al cambio o invitadas por un admin). `AuthProvider` lee
  `terms_acceptance_required` de `/auth/users/me/` (`termsRequired`) y `ProtectedRoute` manda a
  `/aceptar-terminos` (`AcceptTermsPage`). Va después del cambio de contraseña obligatorio
  (`/cambiar-clave`), nunca antes.
- **Sin conexión.** `acceptTerms()` es una escritura encolable (`src/lib/pendingActions.ts`):
  la persona acepta, sigue trabajando y el servidor lo registra al repetir la cola. Mientras la
  acción espera, la cuenta cuenta como aceptada (`acceptanceQueued()`), aunque un `/me` recién
  leído diga lo contrario.
- **Datos que faltan nunca bloquean.** Solo un `true` explícito pide la aceptación
  (`meRequiresTerms()` en `src/lib/terms.ts`). Un `/me` sin el campo (backend anterior, o
  guardado antes de este cambio) es "no hace falta".
- **Un cambio de versión no vuelve a pedirla**: el backend solo mira si existe una aceptación.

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
pantalla con el modal "Plan requerido" en vez de encolarlas), `accountBanner` (`src/lib/accountBanner.ts`, el aviso `AccountBanner`) y `AppLayout`.
Al admin le muestran un aviso con "Agregar tarjeta" hacia `/suscripcion` y los datos siguen a
la vista; la pantalla completa "TRIAL EXPIRADO" queda solo para lo que no se puede leer.

### Cuenta en mora o cancelada

Una suscripción cuyo último cobro falló (`billing_status: "past_due"`) o que ya se canceló
(`"cancelled"`) también queda en solo lectura: el backend contesta `403` con su
`billing_status` a las escrituras. `useTrialGuard` (`src/hooks/useTrialGuard.ts`) da tres
respuestas separadas y cada página las consulta antes de escribir:

| Estado                  | `isBlocked` | `isReadOnly` | `isExportBlocked` | Qué ve quien intenta escribir                                   |
| ----------------------- | ----------- | ------------ | ----------------- | --------------------------------------------------------------- |
| Prueba vencida sin plan | sí          | no           | sí                | `TrialBlockModal`, "Plan requerido"                             |
| `past_due`              | no          | sí           | no                | `PastDueModal`, "Acceso de solo lectura", con "Actualizar pago" |
| `cancelled`             | sí          | no           | no                | `TrialBlockModal`, "Plan requerido"                             |

`isBlocked` y `isReadOnly` nunca son ciertos a la vez: las páginas preguntan primero por
`isBlocked`, así que mientras `past_due` también lo encendía el modal de mora no se abría
nunca.

**Exportar sigue abierto en mora y en cancelada.** El backend deja pasar las cuatro escrituras
del flujo de exportación (`exports/request/`, `exports/<id>/approve/`, `reject/` y
`consume/`) de un tenant `past_due` o `cancelled`; la prueba vencida no las conserva. Por eso
"Exportar CSV" consulta `isExportBlocked` y no el candado de escritura. El plan (Semilla no
exporta), el rol y la aprobación de un administrador siguen valiendo igual. En la cola de
acciones diferidas (`src/lib/pendingActions.ts`), cuando una escritura recibe el `403` de solo
lectura las demás esperan, pero las del flujo de exportación se siguen enviando.

Queda un límite: al administrador de una cuenta `cancelled` `AppLayout` le sigue mostrando
`BlockedScreen` sobre todas las pantallas menos `/suscripcion`, así que en ese estado solo los
demás roles llegan al botón de exportar. Si ese bloqueo debe hacerse a un lado es una decisión
de producto pendiente.

### Tarjeta e historial de pagos: solo el administrador

`GET /api/v1/billing/payment-method/` y `GET /api/v1/billing/payments/` responden `403` a
quien no es administrador, y `GET /api/v1/billing/status/` les llega con `last_four` y
`card_brand` en `null` y `recent_payments` vacío (las claves no cambian). `BillingPage` no
dibuja las secciones de método de pago ni de historial para esos roles, y `warmApiCache` solo
pide el historial cuando el usuario es administrador (`useSync` le pasa `isAdmin`).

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
| `registerUser(...)`                      | POST `/auth/register/` (el último argumento, `acceptTerms`, es la casilla de los Términos)     |
| `confirmEmail(email, code)`              | POST `/auth/confirm-email/`                                                                    |
| `forgotPasswordUser(email)`              | POST `/auth/forgot-password/`                                                                  |
| `resetPassword(token, newPassword)`      | POST `/auth/reset-password/`                                                                   |
| `changePassword(oldPw, newPw)`           | POST `/auth/users/me/change-password/` y guarda el par nuevo de la respuesta                   |
| `acceptTerms()`                          | POST `/auth/users/me/accept-terms/`; sin conexión se encola y se responde como aceptada        |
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

No todos los endpoints lo aceptan. `/finance/suppliers/` lo ignora a propósito:
un proveedor se contrata a nivel de empresa y se le compra desde cualquier sede, así que
`Supplier` no tiene columna de sede. `/finance/statements/` y `/finance/statements/range/`
sí lo aceptan: el histórico se guarda también por sede, sin el parámetro responden el
consolidado y con él el de esa sede, que son dos listas que no se mezclan (cada fila trae
`facility`, el id o `null`). Un usuario limitado a sedes recibe 403 en el consolidado y en
una sede que no es suya, y el histórico de las suyas; la pestaña muestra una explicación,
no un error. Un backend anterior a este cambio responde 400 a `?facility=` ("El histórico
de statements es consolidado..."): `loadStatements` y `loadRangeStatement`
(`features/finance/localFinance.ts`) reconocen ese rechazo, cargan el consolidado y lo
avisan con `consolidatedOnly`, y la página lo rotula como "Todas las sedes". Antes de añadir el parámetro a una llamada nueva,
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

## Alcance por sede en el pull de `/sync/`

`GET /api/v1/sync/` trae `facility_scope` en cada página: `null` si el usuario no está acotado
(un admin nunca lo está) o la lista ordenada de los ids de sus sedes, que puede ser `[]` (acotado
y sin ninguna sede). Es con lo que el servidor recortó las filas de esa respuesta. `lib/sync.ts`
guarda el de su último pull (`sync_meta`, fila `facility_scope`) y, si el que llega es otro, pide
todo de nuevo sin `last_sync` y quita lo que ese pull completo no trajo (`pullFromServer`,
`dropOutOfScope`); el detalle está en "Alcance por sede" de `docs/ARCHITECTURE.md`. Tres valores
que no se confunden: `null` es "sin restricción", `[]` es "ninguna sede" y la ausencia del campo
(un backend anterior) es "no se sabe", y entonces no se compara ni se borra nada.

## Sede obligatoria al crear

Crear animales, cultivos, lotes de producción, insumos, herramientas, compras y pérdidas
exige `facility`, también al importar filas y en el push de `/sync/`. Sin ella el backend
responde `400` con `errors.facility` (código `facility_required`) y `detail` con el mismo
texto; `/sync/` rechaza la entrada con `code: "facility_required"`. Las vacunas (heredan la
sede del animal) y los proveedores (son de la empresa) quedan fuera.

El cliente comprueba la misma regla antes de salir, también sin conexión
(`lib/facilityGuard.ts`, `hooks/useWriteFacility.ts`): `resolve()` toma la sede del registro,
si no la del encabezado, si no la única sede activa del tenant, y manda `facility` en el
cuerpo. Con ninguna lanza `FacilityRequiredError` y abre `FacilityRequiredModal`, así que la
petición ni se encola. Los registros anteriores sin sede se siguen editando sin mandarla; lo
que el backend rechaza es quitarle la sede a uno que ya la tiene.

## Importar desde CSV o Excel

Todos los módulos importan con `POST .../import/` y el cuerpo `{"records": [...]}`. El
archivo se lee en el navegador con `readImportFile()` (`src/lib/importFile.ts`): un CSV se
lee como texto y un `.xlsx` se convierte, desde su primera hoja, al mismo texto CSV, así que
cada módulo conserva su parser y sus reglas de fila. El tipo se decide por el contenido
(solo `.xlsx`; `.xls` y `.xlsm` se rechazan) con topes de 5 MB, 50 MB descomprimido, 5000
filas y 50 columnas; las fórmulas no se evalúan y las fechas salen como `YYYY-MM-DD`. Un
modal que lee un archivo llama a `readImportFile`, no a `FileReader`.

El backend también acepta el libro directamente (`multipart/form-data`, campo `file`), pero
**este cliente no lo usa**: siempre envía `records`. Los encabezados que entiende ese camino
son los campos de la API; los de las plantillas del cliente son los del propio parser CSV de
cada módulo y pueden diferir (ver `docs/roadmap.md`).

Cada fila lleva su `facility`: la de su columna "Sede" o, si no trae, la que usaría un alta
manual (`useStampImportFacility()`: la activa o la única del tenant); el backend además admite `facility` en la raíz del cuerpo
(`{"facility": "<uuid>", "records": [...]}`), que este cliente no necesita. Sin conexión cada
fila se vuelve una creación pendiente (`lib/offlineImport.ts`).

Los números de una celda se leen con cuidado antes de salir: las cantidades con
`parseQuantityText` (tres decimales) y el peso y el precio de Animales, como el dinero de los
demás importes, con `parseDecimalInput` (dos decimales). `445,5` y `445.5` viajan como
`weight_kg: "445.5"`; una celda ambigua (`1.500`) o que no es un número es un error de fila y esa
fila no se envía ni se encola.

## Tipo de cultivo Hortalizas

`/crops/` acepta `type: "hortalizas"` junto a `platano`, `cacao`, `maiz`, `cafe` y `otro`. En
el cliente vive en `CROP_TYPES` (`src/features/cultivos/types.ts`: etiqueta "Hortalizas",
prefijo de código `HOR`), de donde lo leen los selectores, el filtro, la guía del import CSV y
el parser. Producción tiene su propia categoría "Hortalizas" (`produccionService.ts`).

## Un administrador no modifica a otro

`PATCH /auth/users/{id}/` rechaza con `403` cambiar el `role` o el `is_active` de otro
administrador, y `DELETE` sobre él también. La interfaz lo evita antes: en Usuarios la fila de
otro administrador solo ofrece "Restablecer contraseña" (`usuarios-page.tsx`, `isOtherAdmin`),
y la propia solo "Editar mi perfil".

## Preferencias de notificación (WhatsApp)

`GET` y `PATCH /api/v1/notifications/preferences/` (cualquier rol, siempre las propias). La
respuesta trae `whatsapp_available`, `whatsapp_enabled`, `whatsapp_categories`,
`whatsapp_consent_at`, `whatsapp_active`, `phone_masked`, `phone_valid` y la lista
`categories`; el `PATCH` acepta `whatsapp_enabled` y `whatsapp_categories`. Activar exige un
teléfono válido `+<indicativo> <número>` en el perfil y es un opt-in explícito (apagado por
defecto). `useNotificationPreferences` lo lee y `NotificationPreferencesModal`
(abierto desde Notificaciones, `/actividad?preferencias=1`) lo muestra. Guardar es una escritura encolada: la regla va en
`RULES` de `lib/pendingActions.ts`, declarada antes de la de `notifications/<id>/`. El envío
lo hace el backend. Las notificaciones push del dispositivo usan `POST /notifications/webpush/subscribe/` y
`POST /notifications/webpush/unsubscribe/` (`useNotificationPreferences`, `lib/webPush.ts`); el `PATCH` de
preferencias acepta también `webpush_enabled` y `webpush_categories`.

## Tarjeta y cobro con Wompi

Hecho con la documentación de Wompi (docs.wompi.co, Colombia, leída el 2026-11-12) y probado
solo con `fetch` mockeado: todavía no ha corrido contra el sandbox. El navegador usa solo la
llave pública (`VITE_WOMPI_PUBLIC_KEY`) y habla con `VITE_WOMPI_BASE_URL`; la llave privada y
los cobros son del backend.

Guardar una tarjeta (`CardForm`, solo admin, siempre con conexión) son cuatro pasos:

1. **Documentos de Wompi.** Al abrir, `fetchAcceptanceTokens()` (`src/lib/wompi.ts`) pide
   `GET {base}/merchants/{llave pública}`, sin headers propios (el preflight CORS de Wompi no
   admite `x-merchant-public-key`, así que `GET {base}/merchants/info` con ese header solo se usa
   si la primera responde 404 o 410), y lee
   `data.presigned_acceptance` y `data.presigned_personal_data_auth` (cada uno con
   `acceptance_token` y `permalink`). Un `permalink` que no sea `https` se rechaza: termina en
   un `href`.
2. **Aceptación explícita.** Dos casillas obligatorias, sin marcar por defecto, cada una con
   el enlace a su PDF (pestaña nueva, `rel="noopener noreferrer"`): términos y condiciones de
   Wompi, y autorización para el tratamiento de datos personales. "Guardar tarjeta" queda
   deshabilitado hasta que los tokens carguen y las dos estén marcadas. Si los tokens no
   cargan, el formulario lo dice y ofrece "Reintentar" (sin conexión abre
   `NeedsConnectionModal`).
3. **Tokenizar.** `tokenizeCard()` hace `POST {base}/tokens/cards` con la llave pública.
4. **Enviar al backend.** `POST /api/v1/billing/payment-method/` con `wompi_token`,
   `last_four`, `card_brand`, `acceptance_token` (términos) y `accept_personal_auth` (datos
   personales). El backend crea la fuente de pago en Wompi y solo guarda si queda disponible;
   si no, responde un `detail` que el formulario muestra tal cual (`400` tarjeta rechazada o
   verificación 3-D Secure pendiente, `502` Wompi no responde, `503` pagos sin configurar,
   `429` más de 10 intentos por hora).

Los tokens de aceptación vencen (el del ejemplo de Wompi dura una hora). Si pasaron más de 30
minutos desde que se cargaron (`ACCEPTANCE_MAX_AGE_MS`), o el intento anterior falló, el
formulario pide unos nuevos justo antes de enviar; si los documentos cambiaron (otro
`permalink`), desmarca las casillas y pide aceptarlos otra vez.

`GET /billing/status/` trae `has_payment_method` (`true` solo si la tarjeta se puede cobrar)
y `payment_method_needs_update`: `true` para una tarjeta guardada antes de este flujo, que ya
no se puede cobrar. `PaymentMethodSection` muestra entonces "Vuelve a ingresar tu tarjeta" con
la marca y los últimos cuatro dígitos, y el botón "Ingresar tarjeta de nuevo" (solo admin), que
abre el mismo formulario y la reemplaza. Como `has_payment_method` llega en `false`, el resto
de la app la trata como sin tarjeta (`trialNeedsCard`, `accountBanner`).

Las dos peticiones a Wompi van al host de `VITE_WOMPI_BASE_URL`; el CSP de nginx (repo
`terracore-back`, `connect-src`) permite `sandbox.wompi.co` y `production.wompi.co`. El service
worker no las guarda.

## Exportación CSV

El botón de exportar solo se pinta si `csvExport` de `useModuleAccess()` es `true`
(Profesional y Enterprise); Semilla no exporta y no ve aviso de plan. `useRole().canExport`
es solo el rol: un Colaborador (`readonly`) no puede pedirla. Los endpoints de
`/api/v1/exports/` siguen exigiendo plan Profesional o Enterprise en el backend.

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

# Arquitectura: TerraCore Frontend

Última actualización: 2026-10-04

## Stack

| Capa    | Tecnología                                                                      |
| ------- | ------------------------------------------------------------------------------- |
| Build   | Vite 8, TypeScript 6 (strict)                                                   |
| UI      | React 19, React Router 7                                                        |
| Estilos | Tailwind v4 vía `@tailwindcss/vite` (sin `tailwind.config.js`)                  |
| Charts  | Recharts 3                                                                      |
| Íconos  | lucide-react                                                                    |
| Auth    | @react-oauth/google, JWT en localStorage                                        |
| Testing | Vitest + jsdom + @testing-library/react                                         |
| Linting | ESLint 10 + typescript-eslint                                                   |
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
│   ├── billing/                   # Aviso de la cuenta (AccountBanner), pantalla de bloqueo, cancelación
│   ├── dashboard/                 # Widgets y charts del dashboard
│   ├── Insumos/                   # Componentes propios de insumos
│   ├── layout/
│   │   ├── AppLayout.tsx          # Shell: header + menú (lateral en lg+, inferior debajo)
│   │   ├── HeaderFacilityPicker.tsx # Empresa y selector de sede activa (en el header)
│   │   ├── MobileNav.tsx          # Menú inferior (debajo de lg) con la hoja "Más"
│   │   ├── SidebarNav.tsx         # Menú lateral (desde lg), mismos ítems y acciones
│   │   ├── navigation.ts          # Fuente única de ítems y gating de ambos menús
│   │   ├── useNavSession.ts       # Perfil y cierre de sesión compartidos por ambos menús
│   │   ├── ProtectedRoute.tsx     # Guard de sesión (token, espera de `authReady`, `/cambiar-clave`)
│   │   ├── PlanRoute.tsx          # Guard de plan (renderiza ProtectedRoute por dentro)
│   │   ├── OperationRoute.tsx     # Guard del tipo de operación (animales, cultivos, salud animal)
│   │   └── AdminRoute.tsx         # Guard de rol admin (solo `/usuarios` hoy)
│   ├── molecules/                 # Piezas compuestas: InputGroup, Segmented, modales, KPI, charts
│   ├── SaludAnimal/               # Calendario de vacunaciones
│   ├── shared/                    # PageLoader, modales, ScopeBadge, OfflineBanner,
│   │                              # FacilityRequiredModal, OnboardingGuide, CsvImportModal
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
│   │                              # AcceptInvitationPage, ChangePasswordPage, AcceptTermsPage
│   ├── billing/                   # Suscripción: page + service (ruta: /suscripcion)
│   ├── dashboard/                 # DashboardPage
│   ├── facilities/                # Sedes: page + modales (detalle, edición, accesos) + service + types
│   ├── finance/                   # page con tabs + service + types (detalle por plan)
│   ├── herramientas/              # page + service + types (plan-gated)
│   ├── insumos/                   # page + service + types
│   ├── notifications/             # NotificationsPage (/actividad) y NotificationPreferencesModal
│   │                              # (modal de WhatsApp abierto desde Notificaciones)
│   ├── produccion/                # page + service + types
│   ├── salud-animal/              # page + service + types
│   └── usuarios/                  # page + service + types
│
├── hooks/                         # Hooks de estado + CRUD por feature
│   ├── useAnimales.ts
│   ├── useBilling.ts              # Estado de facturación del tenant
│   ├── useDBInit.ts               # Arranque de la base local (Dexie)
│   ├── useCultivos.ts             # Cultivos (Dexie + outbox) y `useCropOptions`
│   ├── useDataSynced.ts           # Recarga una pantalla cuando el servidor aceptó lo encolado
│   ├── useConnectionGuard.tsx     # Abre el aviso "Necesitas conexión para pagar" sin red
│   ├── usePendingActivity.ts      # Lo hecho sin conexión que aún no sincroniza (Panel)
│   ├── useFinance.ts              # Proveedores, compras, pérdidas (Dexie) y cifras derivadas
│   ├── useHerramientas.ts
│   ├── useInsumos.ts
│   ├── useFacilities.ts           # Sedes (Dexie + outbox), con el tope del plan offline
│   ├── useFacilityPermissions.ts  # Accesos usuario-sede (solo admin)
│   ├── useModuleAccess.ts         # Acceso a módulos según plan y tipo de operación (`computeModuleAccess`)
│   ├── useNotifications.ts
│   ├── useNotificationPreferences.ts # Preferencias de WhatsApp (GET/PATCH /notifications/preferences/)
│   ├── useOnlineStatus.ts         # Conectividad del navegador
│   ├── useProduccion.ts
│   ├── useRole.ts                 # Rol del usuario (admin, viewer, etc.)
│   ├── useSaludAnimal.ts
│   ├── useSync.ts                 # Ciclo de sincronización del outbox
│   ├── useTenantStatus.ts         # Estado del tenant (trial, activo, suspendido)
│   ├── useTour.ts                 # Tour guiado de la plataforma
│   ├── useTrialGuard.ts           # Lógica del período de prueba
│   ├── useUsuarios.ts
│   └── useWriteFacility.ts        # Sede con la que se guarda un registro nuevo (`resolve`) y para los imports
│
├── lib/
│   ├── utils.ts                   # cn(): merges Tailwind clases con clsx + tailwind-merge
│   ├── dates.ts                   # Formato y cálculo de fechas
│   ├── db.ts                      # Esquema Dexie (IndexedDB) para modo offline
│   ├── localMetrics.ts            # Panel y Finanzas calculados desde Dexie (espejo del backend)
│   ├── offlineImport.ts           # Importaciones CSV sin conexión (filas al outbox)
│   ├── importFile.ts              # Lee el archivo de un import: CSV o .xlsx (por contenido) a texto CSV
│   ├── facilityGuard.ts           # Regla "sede obligatoria": FacilityRequiredError y el aviso al modal
│   ├── localEffects.ts            # Efectos entre módulos en Dexie (`local_effects`): stock provisional
│   ├── onboarding.ts              # Pasos de la guía del primer ingreso, derivados de los datos
│   ├── apiCache.ts                # Lecturas GET guardadas en Dexie (`api_cache`)
│   ├── swCache.ts                 # Borra el `api-cache` que dejó el service worker de versiones anteriores
│   ├── statusCache.ts             # Último estado del tenant y del usuario, para arrancar sin red
│   ├── operation.ts               # showsAnimals() / showsCrops() según el tipo de operación
│   ├── offlineMutation.ts         # Escrituras optimistas contra la base local
│   ├── outbox.ts                  # Cola de registros pendientes de subir (`/sync/`)
│   ├── pendingActions.ts          # Cola de acciones REST diferidas (invitar usuario, perfil, ...)
│   ├── warmCache.ts               # Guarda las lecturas REST para abrir cada pantalla sin red
│   ├── plan.ts                    # isProfessionalOrEnterprise(), allowsCollaboratorRole()
│   ├── planRecommendation.ts      # Lógica de recomendación de plan
│   ├── seed.ts                    # Carga inicial de la base local
│   ├── sync.ts                    # Pull/push contra el API
│   └── wompi.ts                   # Integración con la pasarela de pago
│
├── pages/
│   └── NotFound.tsx               # Página 404
│
├── services/
│   ├── auth.ts                    # fetchWithAuth(), apiFetch(), getAuthHeader(), token mgmt
│   ├── csvActivity.ts             # Registro de actividad de import/export CSV
│   ├── exportRequest.ts           # Solicitudes de exportación
│   └── tourService.ts             # Progreso del tour guiado
│
└── test/                          # Tests con Vitest (285 de los 289 archivos, ver docs/TESTING.md)
    ├── setup.ts                   # Importa @testing-library/jest-dom/vitest
    └── fakeDexie.ts, liveQuery.ts # Ayudantes: Dexie y useLiveQuery simulados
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

## Offline: todo funciona sin conexión

La regla es que **todas las acciones de todos los módulos funcionan sin conexión** y se
sincronizan al volver la red. La única excepción física es el cobro con tarjeta (Wompi). Hay
tres piezas, cada una para un tipo de dato:

| Pieza                          | Qué cubre                                                                                                                                                                                                                                                                      | Dónde                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| **Dexie + outbox + `/sync/`**  | Los diez modelos que `backend/sync/` lleva: Sedes, Cultivos, Proveedores, Animales, Insumos, Herramientas, Producción, Salud animal, Compras y Pérdidas                                                                                                                        | `lib/db.ts`, `lib/outbox.ts`, `lib/offlineMutation.ts`, `lib/sync.ts` |
| **Cola de acciones diferidas** | Toda escritura REST que no es un registro de esos modelos: invitar usuario, editar rol o estado, reenviar acceso, permisos por sede, tipo de operación, perfil y empresa, cancelar suscripción, referido, notificaciones, solicitudes de exportación, historial de movimientos | `lib/pendingActions.ts`                                               |
| **Lecturas guardadas**         | Las respuestas GET del API, para abrir cada pantalla sin red                                                                                                                                                                                                                   | `lib/apiCache.ts`, `lib/warmCache.ts`                                 |

### Registros sincronizables (Dexie)

El orden de `SYNC_MODELS` es el del push: lo que otros registros referencian va antes
(`facilities`, `crops`, `suppliers`, ..., `purchases`, `losses`), igual que en el backend, así una
sede o un proveedor creados sin conexión ya existen cuando el registro que los usa se valida.
Cada hook lee de Dexie con `useLiveQuery` y recorta con `scopedToFacility`; las escrituras pasan
por `offlineMutation`: en línea van al API y Dexie guarda la copia del servidor, sin conexión se
aplican a la fila local y quedan en el outbox con la `version` que tenía el registro.

- **Cultivos**: igual que Animales. Importar CSV y borrado masivo también (`lib/offlineImport.ts`,
  `useCultivos.bulkRemove`); el servidor reasigna el código si otro dispositivo tomó el mismo
  (`reconciled` en la respuesta del push).
- **Sedes**: el tope del plan se valida sin conexión con el último `limits` guardado y las sedes
  que hay en el dispositivo (`offlineFacilityLimitError`). Si aun así el servidor lo rechaza al
  sincronizar, queda en la bandeja de rechazos con el mensaje y "Mejorar a X".
- **Finanzas**: proveedores, compras (con sus líneas, cada una con su id) y pérdidas. Los
  resúmenes se derivan de Dexie cuando no hay conexión (`lib/localMetrics.ts`, espejo de
  `finance/services.py` y `dashboard/services.py`, respetando el plan: sin Herramientas en
  Semilla) y llevan un aviso ("incluye cambios sin sincronizar"). Al sincronizar se vuelven a
  pedir al servidor. El histórico se persiste en el servidor cuando se lista (`GET /statements/`),
  así que no hay nada que encolar: se recalcula al sincronizar.
  **Histórico por sede**: el histórico sigue la sede del encabezado, como el Resumen. Hay dos
  historiales que no se mezclan, el consolidado (`GET /finance/statements/`) y el de cada sede
  (`?facility=`), y cada uno tiene su propia lectura guardada: la clave es la url con su query, así
  que una sede nunca abre sin conexión con la lista consolidada ni al revés. `warmApiCache` guarda
  la consolidada y una por cada sede que el encabezado deja elegir. El mes en curso se recalcula en
  el dispositivo con el mismo alcance (`currentStatement`), y un registro sin sede solo cuenta en
  el consolidado: las sedes no tienen que sumarlo. Los hooks etiquetan lo cargado con su alcance y
  no lo muestran bajo otro mientras llega la respuesta de la sede nueva.
  **Histórico por período**: "Mensual" (por defecto) lista las filas persistidas de
  `GET /finance/statements/`. "7 días", "90 días", "180 días" y "Personalizado"
  (dos fechas, ambas obligatorias, fin >= inicio, fin <= hoy, máximo 366 días) piden
  `GET /finance/statements/range/?start=&end=` (con `?facility=` si hay sede activa; un
  usuario limitado a sedes recibe 403 en el consolidado o en una sede que no es suya, y entonces
  no ve el control sino la explicación). Sin conexión se calcula desde Dexie con el mismo alcance,
  `statementData` (`rangeStatement` en `lib/localMetrics.ts`): los flujos (ingresos y gastos por
  categoría) son exactos con los registros del dispositivo; el gasto en insumos de Semilla (sale
  de movimientos de stock) y el patrimonio (siempre el valor de hoy, `equity_as_of: "today"`) son
  aproximados y la pantalla lo dice. El control es `components/shared/PeriodBar.tsx`, el mismo de
  Producción con otro conjunto de opciones (`PRODUCTION_PERIODS`, `HISTORY_PERIODS`); las reglas de
  fechas viven en `lib/periodRange.ts`. La pestaña Rentabilidad (Profesional y Enterprise; Semilla, también en
  prueba, no la tiene) muestra el costo y el margen por lote de producción, por animal vendido y
  por cultivo.
- **Panel**: todas las métricas salen de Dexie (también en línea) y "Actividad reciente" lista
  primero lo pendiente con la marca "Pendiente" (`usePendingActivity`).
- **Sede obligatoria**: ningún módulo crea registros ni importa filas sin sede (el backend
  responde `400 facility_required`, `/sync/` rechaza la entrada). La misma regla se comprueba
  antes en el dispositivo, también sin conexión, con la sede activa y la lista de sedes de Dexie
  (`lib/facilityGuard.ts`, `hooks/useWriteFacility.ts`): sede del registro, si no la del
  encabezado, si no la única sede activa del tenant (en Semilla el selector se oculta y no hay
  sede activa, pero hay exactamente una). Con ninguna, el hook lanza `FacilityRequiredError` antes
  de tocar Dexie o el outbox y abre `FacilityRequiredModal` ("Primero crea una sede" con acceso a
  `/sedes?nueva=1`); con varias y el encabezado en "todas", el diálogo pide elegir una. Los
  importes pasan por `useStampImportFacility` y los servicios de importación rechazan una fila
  sin sede (`assertRowsHaveFacility`). Los registros anteriores sin sede no se tocan: la regla es
  de escritura nueva, y en los formularios de edición "Sin sede" solo se ofrece a un registro que
  ya no tenía.
- **Guía del primer ingreso** (`components/shared/OnboardingGuide.tsx`, `lib/onboarding.ts`): en el
  Panel, al administrador con pasos pendientes: completar el perfil, agregar usuarios y crear la
  sede (obligatoria). Se deriva de los datos (perfil con nombre, teléfono y empresa; más de un
  usuario; al menos una sede activa en Dexie), así que desaparece sola, y "Ocultar guía" se guarda
  por usuario en `localStorage`. Cada paso lleva directo a su pantalla: el perfil, `/usuarios?invitar=1`
  y `/sedes?nueva=1`, que abren el formulario una vez.
- **Importaciones CSV y Excel (.xlsx)** de todos los módulos y el **ajuste de stock**: el archivo se lee en
  el navegador (`readImportFile`) y siempre viaja como `records`; sin conexión cada fila es
  una creación del outbox; el ajuste guarda `quantity_base` y `adjustment_id` para que `/sync/`
  aplique la diferencia (ver `queueStockAdjustment`).
- **Peso y precio en el importe de Animales**: se leen con `parseDecimalInput`
  (`features/produccion/numbers.ts`), el mismo lector de dos decimales de los importes de
  Herramientas, Producción y Cultivos y hermano de `parseQuantityText` (tres decimales, Insumos).
  `445,5` y `445.5` son 445.5; `1.500`, `1,500`, `445 kg` o un texto son un error de fila
  ("debe ser un número con máximo 2 decimales"), nunca un número distinto del escrito. Antes el
  peso se limpiaba con una expresión que quitaba la coma y `445,5` se importaba como 4455. Las
  filas de un CSV, de un `.xlsx` y de un importe sin conexión salen del mismo parser.

### Alcance por sede: cuando cambia lo que el usuario puede ver

Otorgar o retirar un acceso a una sede no cambia ninguna fila, así que el pull incremental no lo
delata: las filas de la sede perdida solo dejan de venir (y seguían legibles sin conexión), y las
filas anteriores de una sede ganada quedan detrás de `last_sync`. Hay dos mecanismos:

- **El pull completo** (`pullFromServer(fetch, { full: true })`): pide todo, sin `last_sync`, y si
  leyó todas las páginas `dropOutOfScope` quita las filas que no vinieron. Nunca quita una fila
  con `_dirty`, con una entrada en el outbox o escrita después de empezar el pull. Corre una vez
  al día (`fullPullDue`) y cuando se pide (`requestFullPull`: el admin cambia sus propios accesos
  en este dispositivo, o un push vuelve rechazado sin la copia del servidor).
- **El alcance que anuncia el servidor**: cada página de `GET /sync/` trae `facility_scope`
  (`null` sin restricción, o la lista de sedes, que puede ser vacía). El dispositivo guarda el
  de su último pull en `sync_meta` (fila `facility_scope`, que `clearLocalData` borra con el
  resto; la siembra inicial la deja escrita). Cuando el que llega es distinto, o el dispositivo
  nunca guardó uno, `pullFromServer` hace enseguida ese pull completo: trae lo ganado y quita lo
  perdido, incluidos los registros sin sede (un usuario acotado no los recibe) y los que heredan
  la sede (la vacuna por su animal, las líneas de una compra con ella). También borra las
  lecturas guardadas de `lib/apiCache.ts` (`dropFacilityScopedReads`: todo menos
  `/auth/users/me/` y `/billing/status/`, que no hablan de sedes y hacen falta para arrancar sin
  red) y reinicia el calentamiento para que `warmApiCache` las guarde de nuevo. `useSync` avisa
  con `DATA_SYNCED` para que las pantallas que leen el API se recarguen. La tabla `facilities`
  no se recorta: el servidor le lista todas las sedes a cualquier rol.

Lo pendiente nunca se pierde en silencio. `syncAll` empuja antes de traer: una entrada del
outbox que apunta a una sede perdida ya fue rechazada por el servidor y está en la bandeja
"Cambios rechazados" cuando se mira el alcance. Si el push no pudo resolverla (cuenta en solo
lectura, un pull suelto), su fila se conserva hasta el push que la resuelva. `local_effects` no
necesita nada propio: sus filas son ids y diferencias de stock, las `sent` se liquidan en
cada pull que lee todas las páginas y las `pending` viven mientras su registro siga en el outbox. El alcance
nuevo se guarda solo cuando el pull completo terminó; antes se olvida el anterior, para que un
pull cortado por la red, o un alcance que volvió a moverse entre páginas, se reintente en la
sincronización siguiente. Un cambio de rol entra por el mismo camino: un admin nunca está
acotado (`null`), así que pasar a admin o dejar de serlo mueve el alcance.

Compatibilidad sin banderas: un backend anterior no manda `facility_scope` y entonces no se
compara, no se guarda y no se borra nada (el comportamiento de siempre, con el pull completo
diario); un valor que no sea `null` ni una lista de ids se lee como ausente. Un front anterior
ignora el campo.

### Efectos entre módulos (`lib/localEffects.ts`)

Algunos registros mueven el stock de otro módulo cuando el servidor los aplica
(`backend/sync/services.py`). Sin conexión el efecto se ve de inmediato en el dispositivo, en
Insumos, en el Panel y en los formularios, y nunca se aplica dos veces:

| Registro origen               | Efecto en el servidor                                                                                        | Espejo local                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------- |
| Lote de producción (creación) | `_consume_batch_supplies`: descuenta cada línea con `supply_id`, agrupada por insumo                         | resta provisional por insumo                |
| Lote de producción (edición)  | `_settle_batch_supplies`: descuenta o devuelve la diferencia por insumo contra lo que tiene guardado         | suma o resta provisional de la diferencia   |
| Lote de producción (borrado)  | `_return_batch_supplies`: devuelve todo lo que el lote tenía descontado                                      | suma provisional                            |
| Evento de salud (creación)    | `_discount_vaccine_stock`: descuenta `quantity_used` de `supply_used` y la dosis convertida de `dose_supply` | resta provisional (dosis con `doseToStock`) |
| Evento de salud (borrado)     | `_return_vaccine_stock`: devuelve lo descontado (`quantity_used` y `dose_quantity`)                          | suma provisional                            |

El servidor es el dueño del stock de un lote durante toda su vida, por REST y por `/sync/`, en la
misma transacción que la escritura del lote. Por eso **ninguna pantalla ajusta el stock de un lote
a mano** (ni `adjust-stock` ni un ajuste encolado): el servidor lo contaría dos veces. Compras,
pérdidas, animales y cultivos no mueven ni devuelven stock en el servidor (el costo de lote y las
cifras de Finanzas ya salen de Dexie, `lib/localMetrics.ts`).

**El efecto es una capa encima de la fila, nunca se escribe en ella.** La tabla `local_effects`
guarda el delta ligado al registro origen (`<modelo>:<id>:<operación>`) y lo que se muestra es
`fila.quantity + deltas que cuentan` (`readLiveSupplies`, que leen `useInsumos`, `useProduccion` y
`readSnapshot` de `localMetrics`; la fila sale marcada pendiente). La fila sigue con la cifra del
servidor, así que cuando el registro sincroniza y el pull la reemplaza no hay nada que restar:

- `pending`: cuenta solo mientras el registro origen tiene su entrada en el outbox. Si se cancela
  (creado y borrado sin conexión), el servidor lo rechaza o el pull lo sobrescribe, la entrada
  desaparece y el efecto deja de contar solo, que es la reversión; `purgeEffects` limpia la fila.
- `sent`: el push fue aceptado, el servidor ya descontó pero la fila local aún no lo sabe. Sigue
  contando hasta que un pull que empezó después trae el insumo (`settleSentEffects`), o una
  respuesta del servidor con su stock (ajuste online). Si el insumo tiene un cambio propio sin
  enviar, conserva el efecto hasta que su fila se reemplace.
- Editar un lote cuya creación sigue en el outbox recalcula su efecto `create` desde las líneas
  nuevas (`refreshCreationEffect`): la edición viaja dentro de esa creación.
- Editar sin conexión un lote que el servidor ya tiene suma la diferencia de esa edición
  (`batchDelta`) al efecto `update` del lote (`addUpdateEffect`). Varias ediciones antes de
  sincronizar viajan como una sola entrada del outbox y el servidor compara con lo que tiene
  guardado, así que el efecto acumulado es justo lo que el servidor va a mover. Antes de encolar
  se llama a `purgeEffects`, para que un efecto de una edición que ya no espera (rechazada o
  pisada por el pull) no vuelva a contar con la entrada nueva. Un `update` aceptado pasa a `sent`
  con una clave propia, y deja libre el hueco para otra edición hecha antes del pull.
- Borrar sin conexión un lote que el servidor ya tiene escribe la devolución como efecto `delete`
  (todo lo que el lote tiene en el dispositivo). Si antes hubo ediciones sin sincronizar, el
  borrado viaja en la misma entrada y `markEffectSent` marca los dos efectos: juntos suman lo que
  el servidor devuelve, que es lo que él tenía guardado.
- Con conexión el lote se guarda por REST y el servidor mueve el stock en la misma petición. La
  respuesta no trae los insumos, así que `useProduccion` hace un pull enseguida (`pullFromServer`)
  cuando la escritura cambió el consumo, igual que al borrar una vacuna.
- Una línea sin `supply_id` (texto libre, importada de CSV o anterior al vínculo con el
  inventario) no mueve stock, ni aquí ni en el servidor. El formulario de edición no la vincula
  por nombre: vincularla es agregar ese insumo al lote y el servidor la descontaría entera.
- Límite conocido: una edición hecha sin conexión justo mientras el push de ese mismo lote está
  en vuelo queda encolada sin su parte del efecto hasta la sincronización siguiente, que la
  aplica y trae la cifra del servidor. Es un desfase de pantalla, no de datos.
- El ajuste manual (`queueStockAdjustment`) parte de lo que se ve, pero se escribe sobre la fila y
  su `quantity_base` es el de la fila: los efectos nunca se cuelan en lo que se envía.
- Un lote o una vacuna que no alcanza con el stock que muestra el dispositivo se guarda igual
  (el dispositivo puede estar desactualizado) con un aviso; la decisión es del servidor y, si lo
  rechaza, el descuento se revierte y el rechazo queda en la bandeja.

**La dosis de una vacunación.** Además de `supply_used`, el servidor descuenta la dosis aplicada
del insumo de categoría Vacuna que se llama como la vacuna, en la misma escritura que crea el
registro (REST y `/sync/`), y la devuelve al borrarlo. Antes lo hacía esta app con un
`decrease-stock` aparte después de guardar (o un ajuste encolado sin conexión): no era atómico con
el registro, se aplicaba aunque `/sync/` lo rechazara y nunca se devolvía. **Ninguna pantalla ajusta
un insumo por una vacunación.**

- `vaccineDoseDiscount` (`lib/localEffects.ts`) es el espejo de la regla del servidor
  (`match_dose_supply`): insumo vivo de categoría `vacuna` con exactamente ese nombre; si hay
  varios, el de la sede del animal, luego el de menor código, luego el de menor id. Nunca el propio
  `supply_used` del registro (un insumo no se descuenta dos veces) y nada si el stock que se
  muestra no cubre la dosis. Dexie solo tiene los insumos que el usuario puede ver, que es el
  recorte del servidor para un usuario acotado a unas sedes.
- Sin conexión, `useSaludAnimal.create` escribe un solo efecto `create` con las dos líneas
  (`supply_used` y la dosis). Editar un registro cuya creación sigue en el outbox lo recalcula
  (la edición viaja dentro de esa creación); editar uno que el servidor ya tiene no mueve nada,
  porque lo descontado se fija al crear.
- Borrar escribe la devolución de lo que el registro dice que descontó (`vaccineReturn`:
  `quantity_used` a `supply_used` y `dose_quantity_used` a `dose_supply`). Un registro anterior al
  cambio no trae `dose_supply` y no devuelve nada por la dosis.
- Con conexión la escritura es el registro solo. La respuesta trae `supply_decreased` y
  `dose_decreased`; si movió stock, el hook hace un pull enseguida, igual que al borrar.
- Sin stock para la dosis la vacunación no se bloquea: el registro se guarda, no se descuenta nada
  y se avisa (`doseShortage` del resultado de `create`). Con conexión lo dice el servidor
  (`dose_decreased.discounted = false`, `reason: "insufficient_stock"`); sin conexión, el stock
  que muestra el dispositivo. Si el servidor no pudo descontarla al sincronizar, el push lo
  devuelve en `warnings` (`dose_not_discounted`) y el aviso queda en la bandeja de cambios
  rechazados, con el registro ya aceptado.
- Un historial importado sin conexión entra a `/sync/` como altas: cada fila lleva
  `skip_dose_discount` para que el servidor no descuente su dosis, como el importe con conexión.
- Versiones distintas: una respuesta sin `dose_decreased` significa que el servidor no hizo nada
  por la dosis (ningún insumo coincide, o es un backend anterior al cambio), y esta app no lo hace
  en su lugar. Una app anterior al cambio contra el backend nuevo la descuenta dos veces. Por eso
  los dos repos se promueven juntos, el backend primero.

### Cola de acciones diferidas

`fetchWithAuth` encola una escritura que no llegó al servidor si coincide con una regla de
`pendingActions.ts` y responde `202` con la cabecera `X-TC-Queued` y un cuerpo optimista (un
usuario con id provisional `tmp-...`), así que el llamador sigue como si hubiera funcionado.
Además parchea las respuestas GET guardadas (la lista de usuarios, el estado de la suscripción,
las notificaciones...) para que la pantalla refleje el cambio y marque lo pendiente. Lo que
nunca se encola: los registros de los modelos sincronizables (tienen su outbox), la sesión
(login, refresh) y los pagos (Wompi, medio de pago, activar licencia).

`syncAll(fetch, { sendAction })` hace push, luego repite las acciones **en orden**, luego pull.
Reglas del reenvío:

- Sin respuesta (red): la acción queda en la cola y la corrida se detiene (el orden importa).
- 5xx o 429: reintento con espera exponencial (5 s, 10 s, 20 s... hasta 10 min); tras 6 intentos
  se vuelve un rechazo legible.
- Cualquier otro 4xx es una respuesta final: la acción sale de la cola y el rechazo (con el
  mensaje del servidor) queda en `sync_rejections` para la bandeja; la pantalla se recarga y
  muestra lo que el servidor tiene.
- 401 (sesión) y el 403 de cuenta de solo lectura dejan todo en cola: no es culpa de la acción.
- Idempotencia: una sola corrida a la vez; la acción se marca `sending` antes de salir y, si la
  respuesta se perdió, un "ya existe" al reintentar cuenta como hecho en vez de duplicar; las
  escrituras al mismo recurso se funden en una (`dedupe_key`), y una acción sobre algo creado
  offline (id `tmp-...`) edita o cancela la creación pendiente. Al enviarse una creación, el id
  real reemplaza al provisional en las acciones que esperan.
- El cambio de contraseña no se encola: exige conexión (abre `NeedsConnectionModal`), para que
  ninguna credencial quede guardada en Dexie.

### Estado visible y recarga

`useSync` expone pendientes (outbox + acciones, en vivo), si hay una corrida, el último error y
la última sincronización; `AppLayout` lo muestra (también sin red, con el número de pendientes) y
`SyncRejectionsButton` abre la bandeja con los rechazos de todos los modelos y acciones. Cuando el
servidor acepta trabajo encolado se dispara `DATA_SYNCED` (`useDataSynced`,
`useActivityRefresh`) y las pantallas que leen el API se recargan sin recargar la página.
`warmApiCache` guarda las lecturas REST tras sincronizar, para que cada pantalla abra sin red
aunque no se haya visitado antes.

### Service worker

El service worker es el que genera Workbox (`vite-plugin-pwa`, en `vite.config.ts`) y **solo
precachea el shell de la app** (JS, CSS, HTML, íconos, las fotos `.webp` del login y fuentes) e
importa `public/sw-push.js` para las notificaciones push: no guarda ninguna respuesta del
API. No agregues una ruta `runtimeCaching` para `/api/`. Cache Storage se indexa por URL, sin
usuario ni token, así que la ruta `NetworkFirst` que existía antes le respondía a la cuenta
siguiente de un dispositivo compartido, sin red o con red lenta (10 s), con la respuesta de la
cuenta anterior como un `200` normal. Esa respuesta no traía `X-TC-Stale`, y `fetchWithAuth` la
tomaba por fresca y la guardaba. Las lecturas sin conexión del API salen solo de `lib/apiCache.ts`
(Dexie, por usuario).

Las versiones anteriores dejaron un caché `api-cache` en Cache Storage que Workbox no borra por sí
solo. `dropLegacyApiCache()` (`lib/swCache.ts`) lo borra al arrancar la app (`main.tsx`) y dentro
de `clearLocalData()`, es decir, al cerrar sesión y al cambiar de cuenta. No hace nada donde no
hay Cache API, nunca lanza y el borrado de la base local no lo espera. `test/swCache.test.ts`
falla si la ruta vuelve a `vite.config.ts`.

### Almacenamiento persistente

Todo lo que la app guarda en el dispositivo vive en IndexedDB: las tablas de Dexie, el outbox con
los cambios sin sincronizar y la cola de acciones diferidas. Por defecto ese almacenamiento es
"best effort": un navegador con poco espacio puede borrar el origen entero sin preguntar.
`requestPersistentStorage()` (`lib/persistStorage.ts`) le pide al navegador conservarlo
(`navigator.storage.persist()`). Detecta la API antes de usarla, no pide de nuevo si ya es
persistente (`persisted()`), corre en segundo plano sin bloquear nada, nunca lanza y pide como
mucho una vez por carga de la página. Lo llama `AuthProvider` cuando hay sesión, nunca en las
pantallas públicas: algunos navegadores muestran un aviso de permiso. El navegador decide
(Chromium según sus propias heurísticas, por ejemplo una PWA instalada; Firefox puede preguntar)
y una negativa deja todo como estaba. No hay interfaz nueva.

### Preferencias de notificación (WhatsApp)

El modal `NotificationPreferencesModal` (botón Preferencias de `/actividad`, que abre
`?preferencias=1`; la ruta vieja `/actividad/preferencias` redirige ahí) con `useNotificationPreferences` muestra el
opt-in de WhatsApp y sus categorías, servidos por `/notifications/preferences/` en
`terracore-back` (apagado por defecto, el teléfono llega enmascarado). Guardar es una escritura
de la cola de acciones diferidas (`RULES` de `pendingActions.ts`, antes de la regla de
`notifications/<id>/`, que leería "preferences" como un id). El envío lo hace el backend y
falta la configuración de Meta. El mismo modal activa las notificaciones push del dispositivo (Web Push):
`lib/webPush.ts` suscribe el navegador y la manda a `POST /notifications/webpush/subscribe/`
(`unsubscribe/` para apagarlas), y `public/sw-push.js`, importado en el service worker de Workbox
(`importScripts` en `vite.config.ts`), muestra el aviso y abre `/actividad` al tocarlo.

### Pagos

Sin conexión, pagar, agregar, cambiar o quitar el medio de pago y activar una licencia abren el
aviso "Necesitas conexión para pagar" (`NeedsConnectionModal`, `useConnectionGuard`) en vez de
fingir éxito; los botones no se deshabilitan.

### Cierre de sesión

Cerrar sesión borra todas las tablas (`clearLocalData`, incluidas las de los modelos nuevos y la
cola); el menú pide confirmación si hay pendientes (outbox o acciones) o no hay conexión. Un
usuario distinto nunca hereda la base del anterior (`claimLocalData`). `clearLocalData` también
borra el `api-cache` de Cache Storage que dejaron las versiones anteriores (ver Service worker).

## Mapeo backend ↔ frontend

Los servicios incluyen funciones `fromBackend()` / `toBackend()` para traducir entre snake_case del API Django y camelCase del frontend.

## State management

Sin librería de estado global (sin Redux/Zustand). El estado vive en:

1. `AuthContext`: sesión del usuario (token, rol, plan, mustChangePassword)
2. `FacilityContext`: sede activa; `facilityId === null` significa consolidado
3. `SyncContext`: estado de la sincronización offline (pendientes del outbox y de la cola de acciones, corrida en curso, último error)
4. Hooks por feature: `{ data, loading, error, create, update, remove }`
5. Estado local en componentes: formularios, modales, filtros

## Routing

Toda la definición de rutas está en `App.tsx`. Cinco guards:

| Guard            | Comportamiento                                                                                                                                                          |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ProtectedRoute` | Redirige a `/ingresar` si no hay token, espera si `authReady` es falso y redirige a `/cambiar-clave` si `mustChangePassword` y a `/aceptar-terminos` si `termsRequired` |
| `PublicRoute`    | Redirige a `/panel` si ya hay token                                                                                                                                     |
| `PlanRoute`      | Verifica el plan del tenant (`tools`, `finance`, `facilities`); renderiza `ProtectedRoute` por dentro                                                                   |
| `OperationRoute` | Verifica lo que produce el tenant (`animals`, `crops`, `healthAnimals`); no depende del plan                                                                            |
| `AdminRoute`     | Verifica el rol admin (solo `/usuarios` hoy); va dentro de `ProtectedRoute`                                                                                             |

## Alias de paths

`@/` resuelve a `src/`. Configurado en `vite.config.ts` y `tsconfig.app.json`.

## Chunking

Vite agrupa chunks manualmente (ver `vite.config.ts`):

- `vendor`: react, react-dom, react-router
- `charts`: recharts
- Cada feature → su propio chunk (lazy loading con `React.lazy`)

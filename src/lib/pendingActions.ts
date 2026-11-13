import { db, type PendingAction } from './db'
import { OfflineError, OFFLINE_WRITE_MESSAGE } from './apiCache'
import { apiErrorMessage } from './apiError'
import { ACCEPT_TERMS_DEDUPE } from './terms'

/**
 * Queue of deferred REST actions: the offline support of every write that is
 * not a record of a synced model (invite a user, change a role, grant a
 * facility, edit the profile, mark a notification, cancel the plan, request an
 * export...).
 *
 * `fetchWithAuth` calls `queueOfflineWrite` when such a request cannot reach
 * the server. The request is stored in Dexie (`pending_actions`), the saved
 * answers of the GETs it changes are patched so the screens show the change
 * right away, and the caller gets a synthetic `Response` that says "accepted"
 * (HTTP 202 with the `X-TC-Queued` header and an optimistic body), so it goes
 * on as if the write had worked. `processPendingActions` replays them in order
 * when the connection returns:
 *
 * - A network failure leaves the action queued and stops the run: order matters
 *   (an invitation before the permission of that user).
 * - A 5xx or 429 retries later with exponential backoff and, after
 *   `MAX_SERVER_ATTEMPTS`, becomes a refusal the user can read.
 * - Any other 4xx is a final answer of the server: the action is removed and a
 *   refusal is kept in `sync_rejections` with the server's message, so nothing
 *   is lost silently. The screens reload from the server and show the truth.
 * - A 401 (the session could not be renewed) or the 403 of a read-only account
 *   leave everything queued: it is not the action's fault. The one thing a
 *   read-only account still sends is its export flow (request, approve, reject,
 *   consume), which the backend keeps open for an overdue or cancelled account:
 *   those actions go out even when an earlier action of another kind is waiting.
 *
 * Idempotency. An action is sent by one runner at a time (`running`), and its
 * row is marked `sending` before the request leaves. If the page dies while
 * `sending` the answer is unknown: on the retry, a `400`/`409` that says the
 * thing already exists is read as "it did get through" and the action is
 * dropped without a refusal, instead of a duplicate. Writes to one resource
 * made offline are merged into a single action (`dedupe_key`), and an action on
 * something that only exists locally (`temp_id`) edits or cancels the pending
 * creation. When a creation is sent, the real id replaces the temporary one in
 * the actions still waiting.
 *
 * What is never queued here (the request fails with `OfflineError`): the
 * records of the synced models, which have their own outbox and `/sync/`; the
 * session endpoints; and the payment ones, which need Wompi and the network.
 */

/** Header of the synthetic response of an action that was queued, not sent. */
export const QUEUED_HEADER = 'X-TC-Queued'

/** After this many 5xx/429 answers the action is given up. */
export const MAX_SERVER_ATTEMPTS = 6

const TEMP_PREFIX = 'tmp-'

type Method = PendingAction['method']
type Json = Record<string, unknown>

/** What a rule decides about a request. */
interface Plan {
  module: string
  label: string
  dedupe_key?: string | null
  /** The creation yields a placeholder id: later edits of it merge here. */
  temp_id?: string | null
  /**
   * With the same `dedupe_key`, a pending action of the opposite method undoes
   * this one: scheduling a cancellation and revoking it before either was sent
   * is nothing to send.
   */
  cancels_opposite?: boolean
  /** Optimistic answer. */
  response?: { status?: number; body?: unknown }
  /** Patches the saved GET answers (and anything else local). */
  apply?: () => Promise<void>
}

interface RuleCtx {
  method: Method
  path: string
  url: string
  body: Json | null
  match: RegExpMatchArray
}

interface Rule {
  methods: Method[]
  path: RegExp
  plan: (ctx: RuleCtx) => Promise<Plan>
  /**
   * Runs once the server accepted the replay of an action of this rule, for what
   * has to be true locally from then on (a saved answer that a request made in
   * between left stale).
   */
  sent?: () => Promise<void>
}

// ---------------------------------------------------------------------------
// Saved GET answers: patched so the screens show the pending change.
// ---------------------------------------------------------------------------

interface CacheRow {
  key: string
  body: string
  cached_at: string
}

function listOf(data: unknown): { items: Json[]; rebuild: (items: Json[]) => unknown } | null {
  if (Array.isArray(data)) return { items: data as Json[], rebuild: (items) => items }
  if (data && typeof data === 'object') {
    const d = data as Json
    for (const key of ['results', 'notifications']) {
      if (Array.isArray(d[key])) {
        return {
          items: d[key] as Json[],
          rebuild: (items) => ({
            ...d,
            [key]: items,
            ...(typeof d.count === 'number' ? { count: items.length } : {}),
          }),
        }
      }
    }
  }
  return null
}

async function rowsUnder(prefix: string): Promise<CacheRow[]> {
  const all = (await db.api_cache.toArray()) as CacheRow[]
  return all.filter((r) => r.key === prefix || r.key.startsWith(prefix))
}

async function writeRow(row: CacheRow, data: unknown): Promise<void> {
  await db.api_cache.put({ ...row, body: JSON.stringify(data) })
}

/** Adds an item to every saved list under `prefix`. */
export async function cacheAdd(prefix: string, item: Json): Promise<void> {
  for (const row of await rowsUnder(prefix)) {
    try {
      const list = listOf(JSON.parse(row.body))
      if (!list) continue
      await writeRow(row, list.rebuild([item, ...list.items.filter((i) => i.id !== item.id)]))
    } catch {
      /* a row that does not parse is left alone */
    }
  }
}

/** Merges `changes` into the item `id` of every saved list under `prefix`, and into a saved detail. */
export async function cachePatch(prefix: string, id: string, changes: Json): Promise<void> {
  for (const row of await rowsUnder(prefix)) {
    try {
      const data = JSON.parse(row.body)
      const list = listOf(data)
      if (list) {
        if (!list.items.some((i) => i.id === id)) continue
        await writeRow(
          row,
          list.rebuild(list.items.map((i) => (i.id === id ? { ...i, ...changes } : i))),
        )
      } else if (data && typeof data === 'object' && (data as Json).id === id) {
        await writeRow(row, { ...(data as Json), ...changes })
      }
    } catch {
      /* a row that does not parse is left alone */
    }
  }
}

/** Removes the item `id` from every saved list under `prefix`. */
export async function cacheRemove(prefix: string, id: string): Promise<void> {
  for (const row of await rowsUnder(prefix)) {
    try {
      const list = listOf(JSON.parse(row.body))
      if (!list) continue
      if (!list.items.some((i) => i.id === id)) continue
      await writeRow(row, list.rebuild(list.items.filter((i) => i.id !== id)))
    } catch {
      /* a row that does not parse is left alone */
    }
  }
}

/** Merges `changes` into the saved object answered by exactly `path`. */
export async function cacheMerge(path: string, changes: Json): Promise<Json | null> {
  const row = (await db.api_cache.get(path)) as CacheRow | undefined
  if (!row) return null
  try {
    const data = JSON.parse(row.body) as Json
    const merged = { ...data, ...changes }
    await writeRow(row, merged)
    return merged
  } catch {
    return null
  }
}

async function cachedItem(prefix: string, id: string): Promise<Json | null> {
  for (const row of await rowsUnder(prefix)) {
    try {
      const data = JSON.parse(row.body)
      const list = listOf(data)
      const found = list
        ? list.items.find((i) => i.id === id)
        : (data as Json).id === id
          ? (data as Json)
          : undefined
      if (found) return found
    } catch {
      /* skip */
    }
  }
  return null
}

function newTempId(): string {
  return `${TEMP_PREFIX}${crypto.randomUUID()}`
}

/** True for the placeholder id of something created offline and not sent yet. */
export function isTempId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith(TEMP_PREFIX)
}

const nowIso = () => new Date().toISOString()

/** Status of the account the app last knew, patched in place (localStorage + saved GET). */
async function patchStatus(changes: Json): Promise<Json | null> {
  const merged = await cacheMerge('/api/v1/billing/status/', changes)
  try {
    const { readStatusCache, writeStatusCache } = await import('./statusCache')
    const current = readStatusCache<Json>()
    if (current) writeStatusCache({ ...current, ...changes })
  } catch {
    /* the status cache is a convenience */
  }
  return merged
}

// ---------------------------------------------------------------------------
// Rules: which writes are queued, what they say, what they change locally.
// ---------------------------------------------------------------------------

const API = '/api/v1'
const USERS = `${API}/auth/users/`
const PERMISSIONS = `${API}/facilities/permissions/`
const NOTIFICATIONS = `${API}/notifications/`

const RULES: Rule[] = [
  // ── Usuarios ────────────────────────────────────────────────────────────
  {
    methods: ['POST'],
    path: /^\/api\/v1\/auth\/users\/$/,
    plan: async ({ body }) => {
      const b = body ?? {}
      const tempId = newTempId()
      const user: Json = {
        id: tempId,
        code: '',
        full_name: b.full_name ?? '',
        email: b.email ?? '',
        role: b.role ?? 'operator',
        phone: b.phone ?? '',
        position: b.position ?? '',
        documento: b.documento ?? '',
        is_active: true,
        date_joined: typeof b.date_joined === 'string' ? b.date_joined : nowIso(),
        last_login: null,
        _pending: true,
      }
      const email = String(b.email ?? '')
      return {
        module: 'Usuarios',
        label: `Invitar a ${String(b.full_name || email)}`,
        temp_id: tempId,
        response: {
          status: 202,
          body: {
            user,
            email,
            invitation_sent: true,
            detail: `Guardamos la invitación. Enviaremos el correo a ${email} cuando vuelva la conexión.`,
          },
        },
        apply: () => cacheAdd(USERS, user),
      }
    },
  },
  // Accepting the Términos is what lets an account without an acceptance into the
  // app, so it cannot depend on the connection: a device may learn it is required
  // (the saved `/me`) and then go offline. The saved `/me` stops asking right away
  // and the server records the acceptance at replay (it keeps the first one, so a
  // repeat is harmless). `sent` patches `/me` again: a fresh `/me` read while the
  // action was waiting still said "required" and was saved over the patch.
  {
    methods: ['POST'],
    path: /^\/api\/v1\/auth\/users\/me\/accept-terms\/$/,
    plan: async () => ({
      module: 'Perfil',
      label: 'Aceptar los Términos, la Política de privacidad y la Política de Habeas Data',
      dedupe_key: ACCEPT_TERMS_DEDUPE,
      response: {
        status: 202,
        body: { detail: 'Registramos tu aceptación.', terms_acceptance_required: false },
      },
      apply: async () => {
        await cacheMerge(`${USERS}me/`, { terms_acceptance_required: false })
      },
    }),
    sent: async () => {
      await cacheMerge(`${USERS}me/`, { terms_acceptance_required: false })
    },
  },
  // Password changes are deliberately not queued: the new password would sit in
  // IndexedDB until the connection came back. They need a connection.
  {
    methods: ['PATCH', 'PUT'],
    path: /^\/api\/v1\/auth\/users\/me\/$/,
    plan: async ({ body }) => {
      const changes: Json = { ...(body ?? {}), _pending: true }
      const merged = (await cacheMerge(`${USERS}me/`, changes)) ?? changes
      return {
        module: 'Perfil',
        label: 'Actualizar tu perfil',
        dedupe_key: 'PATCH:/auth/users/me/',
        response: { status: 202, body: merged },
        apply: async () => {
          const id = typeof merged.id === 'string' ? merged.id : null
          if (id) await cachePatch(USERS, id, changes)
        },
      }
    },
  },
  {
    methods: ['PATCH', 'PUT'],
    path: /^\/api\/v1\/auth\/users\/([^/]+)\/$/,
    plan: async ({ body, match }) => {
      const id = match[1]
      const changes: Json = { ...(body ?? {}), _pending: true }
      const current = (await cachedItem(USERS, id)) ?? { id }
      return {
        module: 'Usuarios',
        label: `Actualizar a ${String(body?.full_name ?? current.full_name ?? 'un usuario')}`,
        dedupe_key: `PATCH:${id}`,
        response: { status: 202, body: { ...current, ...changes } },
        apply: () => cachePatch(USERS, id, changes),
      }
    },
  },
  {
    methods: ['DELETE'],
    path: /^\/api\/v1\/auth\/users\/([^/]+)\/$/,
    plan: async ({ match }) => {
      const id = match[1]
      const current = await cachedItem(USERS, id)
      return {
        module: 'Usuarios',
        label: `Eliminar a ${String(current?.full_name ?? 'un usuario')}`,
        response: { status: 204 },
        apply: () => cacheRemove(USERS, id),
      }
    },
  },
  {
    methods: ['POST'],
    path: /^\/api\/v1\/auth\/users\/([^/]+)\/reset-password\/$/,
    plan: async ({ match }) => {
      const current = await cachedItem(USERS, match[1])
      return {
        module: 'Usuarios',
        label: `Reenviar acceso a ${String(current?.full_name ?? 'un usuario')}`,
        dedupe_key: `POST:reset:${match[1]}`,
        response: {
          status: 202,
          body: { detail: 'Enviaremos el acceso cuando vuelva la conexión.' },
        },
      }
    },
  },

  // ── Permisos de sede ────────────────────────────────────────────────────
  {
    methods: ['POST'],
    path: /^\/api\/v1\/facilities\/permissions\/$/,
    plan: async ({ body }) => {
      const tempId = newTempId()
      const row: Json = {
        id: tempId,
        user: body?.user,
        facility: body?.facility,
        created_at: nowIso(),
        _pending: true,
      }
      return {
        module: 'Sedes',
        label: 'Dar acceso a una sede',
        temp_id: tempId,
        response: { status: 202, body: row },
        apply: () => cacheAdd(PERMISSIONS, row),
      }
    },
  },
  {
    methods: ['DELETE'],
    path: /^\/api\/v1\/facilities\/permissions\/([^/]+)\/$/,
    plan: async ({ match }) => ({
      module: 'Sedes',
      label: 'Quitar acceso a una sede',
      response: { status: 204 },
      apply: () => cacheRemove(PERMISSIONS, match[1]),
    }),
  },

  // ── Suscripción y empresa ───────────────────────────────────────────────
  {
    methods: ['PATCH'],
    path: /^\/api\/v1\/billing\/status\/$/,
    plan: async ({ body }) => {
      const merged = await patchStatus({ ...(body ?? {}) })
      return {
        module: 'Suscripción',
        label: 'Cambiar el tipo de operación',
        dedupe_key: 'PATCH:billing-status',
        response: { status: 202, body: { ...(merged ?? {}), ...(body ?? {}) } },
      }
    },
  },
  {
    methods: ['POST'],
    path: /^\/api\/v1\/billing\/cancel\/$/,
    plan: async () => {
      const requested = nowIso()
      const effective = new Date(Date.now() + 30 * 86_400_000).toISOString()
      await patchStatus({
        cancellation_requested_at: requested,
        cancellation_effective_at: effective,
      })
      return {
        module: 'Suscripción',
        label: 'Programar la cancelación',
        dedupe_key: 'billing-cancel',
        cancels_opposite: true,
        response: {
          status: 202,
          body: {
            detail: 'Guardamos tu solicitud. Se enviará cuando vuelva la conexión.',
            cancellation_requested_at: requested,
            cancellation_effective_at: effective,
            notice_days: 30,
          },
        },
      }
    },
  },
  {
    methods: ['DELETE'],
    path: /^\/api\/v1\/billing\/cancel\/$/,
    plan: async () => {
      await patchStatus({ cancellation_requested_at: null, cancellation_effective_at: null })
      return {
        module: 'Suscripción',
        label: 'Revertir la cancelación',
        dedupe_key: 'billing-cancel',
        cancels_opposite: true,
        response: {
          status: 202,
          body: {
            detail: 'Guardamos tu solicitud. Se enviará cuando vuelva la conexión.',
            next_billing_date: null,
          },
        },
      }
    },
  },
  {
    methods: ['POST'],
    path: /^\/api\/v1\/billing\/referral\/$/,
    plan: async ({ body }) => {
      const code = String(body?.referral_code ?? '')
      await patchStatus({ referral_code: code, referral_editable: false })
      return {
        module: 'Suscripción',
        label: 'Guardar el código de referido',
        dedupe_key: 'billing-referral',
        response: {
          status: 202,
          body: {
            detail: 'Guardamos tu código. Se enviará cuando vuelva la conexión.',
            referral_code: code,
          },
        },
      }
    },
  },

  // ── Notificaciones ──────────────────────────────────────────────────────
  // Preferences first: the catch-all `notifications/<id>/` rule below would
  // otherwise read "preferences" as a notification id.
  {
    methods: ['PATCH'],
    path: /^\/api\/v1\/notifications\/preferences\/$/,
    plan: async ({ body }) => {
      const changes: Json = { ...(body ?? {}), _pending: true }
      const merged = (await cacheMerge(`${NOTIFICATIONS}preferences/`, changes)) ?? changes
      return {
        module: 'Notificaciones',
        label: 'Guardar tus preferencias de aviso',
        dedupe_key: 'PATCH:notifications/preferences/',
        response: { status: 202, body: merged },
      }
    },
  },
  {
    methods: ['PATCH', 'POST'],
    path: /^\/api\/v1\/notifications\/(read|[^/]+)\/(?:mark-read\/)?$/,
    plan: async ({ method, match, body }) => {
      const id = match[1] === 'read' ? null : match[1]
      const ids = id ? [id] : Array.isArray(body?.ids) ? (body!.ids as string[]) : null
      const apply = async () => {
        for (const row of await rowsUnder(NOTIFICATIONS)) {
          try {
            const data = JSON.parse(row.body)
            const list = listOf(data)
            if (!list) continue
            const items = list.items.map((n) =>
              !ids || ids.includes(String(n.id)) ? { ...n, read: true } : n,
            )
            const rebuilt = list.rebuild(items) as Json
            if (!Array.isArray(rebuilt) && typeof rebuilt.unread_count === 'number') {
              rebuilt.unread_count = items.filter((n) => !n.read).length
            }
            await writeRow(row, rebuilt)
          } catch {
            /* skip */
          }
        }
      }
      return {
        module: 'Notificaciones',
        label: ids ? 'Marcar notificaciones como leídas' : 'Marcar todas como leídas',
        dedupe_key: ids ? null : `${method}:read-all`,
        response: { status: 200, body: { detail: 'ok' } },
        apply,
      }
    },
  },
  {
    methods: ['DELETE'],
    path: /^\/api\/v1\/notifications\/([^/]+)\/$/,
    plan: async ({ match }) => ({
      module: 'Notificaciones',
      label: 'Eliminar una notificación',
      response: { status: 204 },
      apply: async () => {
        for (const row of await rowsUnder(NOTIFICATIONS)) {
          try {
            const data = JSON.parse(row.body)
            const list = listOf(data)
            if (!list) continue
            const items = list.items.filter((n) => String(n.id) !== match[1])
            const rebuilt = list.rebuild(items) as Json
            if (!Array.isArray(rebuilt) && typeof rebuilt.unread_count === 'number') {
              rebuilt.unread_count = items.filter((n) => !n.read).length
            }
            await writeRow(row, rebuilt)
          } catch {
            /* skip */
          }
        }
      },
    }),
  },

  {
    methods: ['POST'],
    path: /^\/api\/v1\/notifications\/log-csv\/$/,
    plan: async ({ body }) => ({
      module: 'Notificaciones',
      label: `Registrar ${body?.action === 'importacion' ? 'una importación' : 'una exportación'} de ${String(body?.module ?? 'datos')}`,
      response: { status: 202, body: { detail: 'ok' } },
    }),
  },

  // ── Exportaciones ───────────────────────────────────────────────────────
  {
    methods: ['POST'],
    path: /^\/api\/v1\/exports\/request\/$/,
    plan: async ({ body }) => {
      const tempId = newTempId()
      return {
        module: 'Exportaciones',
        label: `Solicitar exportar ${String(body?.module ?? 'datos')}`,
        temp_id: tempId,
        response: { status: 202, body: { id: tempId, status: 'pendiente' } },
      }
    },
  },
  {
    methods: ['PATCH'],
    path: /^\/api\/v1\/exports\/([^/]+)\/(approve|reject)\/$/,
    plan: async ({ match }) => ({
      module: 'Exportaciones',
      label: match[2] === 'approve' ? 'Aprobar una exportación' : 'Rechazar una exportación',
      dedupe_key: `export:${match[1]}`,
      response: { status: 200, body: { id: match[1] } },
    }),
  },
  {
    methods: ['POST'],
    path: /^\/api\/v1\/exports\/([^/]+)\/consume\/$/,
    plan: async ({ match }) => ({
      module: 'Exportaciones',
      label: 'Registrar una exportación',
      dedupe_key: `export-consume:${match[1]}`,
      response: { status: 200, body: { id: match[1] } },
    }),
  },

  // ── Historial de movimientos de insumos ─────────────────────────────────
  {
    methods: ['DELETE'],
    path: /^\/api\/v1\/inventory\/movements\/([^/]+)\/$/,
    plan: async ({ match }) => ({
      module: 'Insumos',
      label: 'Eliminar un movimiento de inventario',
      dedupe_key: `movement:${match[1]}`,
      response: { status: 204 },
      apply: () => cacheRemove(`${API}/inventory/movements/`, match[1]),
    }),
  },
  {
    methods: ['POST'],
    path: /^\/api\/v1\/inventory\/movements\/([^/]+)\/reverse\/$/,
    plan: async ({ match }) => ({
      module: 'Insumos',
      label: 'Revertir un movimiento de inventario',
      dedupe_key: `movement:${match[1]}`,
      response: { status: 202, body: { id: match[1], supply: null, cantidad_nueva: null } },
    }),
  },
]

// ---------------------------------------------------------------------------
// Entry point of the offline path of `fetchWithAuth`.
// ---------------------------------------------------------------------------

function pathOf(url: string): string {
  try {
    return new URL(url, 'http://local.invalid').pathname
  } catch {
    return url.split('?')[0]
  }
}

function parseBody(raw: unknown): Json | null {
  if (typeof raw !== 'string' || !raw) return null
  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Json) : null
  } catch {
    return null
  }
}

function synthetic(plan: Plan): Response {
  const status = plan.response?.status ?? 202
  const headers = { 'Content-Type': 'application/json', [QUEUED_HEADER]: '1' }
  if (status === 204) return new Response(null, { status, headers: { [QUEUED_HEADER]: '1' } })
  return new Response(JSON.stringify(plan.response?.body ?? { detail: 'ok' }), { status, headers })
}

/** True when the response is the synthetic answer of an action that was queued, not sent. */
export function wasQueued(res: Response): boolean {
  return res.headers?.get?.(QUEUED_HEADER) === '1'
}

function ruleFor(method: Method, path: string): { rule: Rule; match: RegExpMatchArray } | null {
  for (const rule of RULES) {
    if (!rule.methods.includes(method)) continue
    const match = path.match(rule.path)
    if (match) return { rule, match }
  }
  return null
}

/** Whether a write to `url` is one the queue takes (see the rules above). */
export function isQueueable(url: string, method: string): boolean {
  return ruleFor(method.toUpperCase() as Method, pathOf(url)) !== null
}

/**
 * Called by `fetchWithAuth` for a write that never reached the server. Returns
 * the synthetic answer when the write is queued, or throws the `OfflineError`
 * the callers already know for the ones that cannot be.
 */
export async function queueOfflineWrite(url: string, options: RequestInit): Promise<Response> {
  const method = (options.method ?? 'GET').toUpperCase() as Method
  const path = pathOf(url)
  const found = ruleFor(method, path)
  if (!found) throw new OfflineError(OFFLINE_WRITE_MESSAGE)

  const body = parseBody(options.body)
  const plan = await found.rule.plan({ method, path, url, body, match: found.match })

  // An action on something created offline that has not been sent yet edits
  // or cancels that creation instead of queueing a request for an id the
  // server does not know.
  const target = path.match(/\/([^/]+)\/(?:reset-password\/)?$/)?.[1]
  if (target && isTempId(target)) {
    const handled = await foldIntoPendingCreation(target, method, body)
    if (handled) {
      await plan.apply?.()
      announcePending()
      return synthetic(plan)
    }
  }

  // A newer write to the same resource replaces the pending one.
  if (plan.dedupe_key) {
    const same = (await db.pending_actions.toArray()).find(
      (a) => a.dedupe_key === plan.dedupe_key && a.state === 'pending',
    )
    if (same?.id !== undefined && plan.cancels_opposite && same.method !== method) {
      await db.pending_actions.delete(same.id)
      await plan.apply?.()
      announcePending()
      return synthetic(plan)
    }
    if (same?.id !== undefined) {
      const merged =
        method === 'PATCH' || method === 'PUT'
          ? JSON.stringify({ ...(parseBody(same.body) ?? {}), ...(body ?? {}) })
          : (options.body as string | null)
      await db.pending_actions.update(same.id, {
        body: merged ?? null,
        label: plan.label,
        created_at: same.created_at,
      })
      await plan.apply?.()
      announcePending()
      return synthetic(plan)
    }
  }

  await db.pending_actions.add({
    method,
    // As it was asked for (a path, or an absolute url when the API is on
    // another origin): that is what the replay sends.
    url,
    body: typeof options.body === 'string' ? options.body : null,
    label: plan.label,
    module: plan.module,
    dedupe_key: plan.dedupe_key ?? null,
    created_at: nowIso(),
    attempts: 0,
    next_attempt_at: null,
    last_error: null,
    state: 'pending',
    temp_id: plan.temp_id ?? null,
  })
  await plan.apply?.()
  announcePending()
  return synthetic(plan)
}

/** Edits or cancels the pending creation that owns `tempId`. Returns false when there is none. */
async function foldIntoPendingCreation(
  tempId: string,
  method: Method,
  body: Json | null,
): Promise<boolean> {
  const creation = (await db.pending_actions.toArray()).find((a) => a.temp_id === tempId)
  if (!creation || creation.id === undefined) return false
  if (method === 'DELETE') {
    await db.pending_actions.delete(creation.id)
    return true
  }
  if (method === 'PATCH' || method === 'PUT') {
    await db.pending_actions.update(creation.id, {
      body: JSON.stringify({ ...(parseBody(creation.body) ?? {}), ...(body ?? {}) }),
    })
    return true
  }
  return false
}

// ---------------------------------------------------------------------------
// Replaying the queue.
// ---------------------------------------------------------------------------

/** Fired when an action is queued: the sync runner tries it right away if there is a connection. */
export const PENDING_ACTIONS_CHANGED = 'tc:action-queued'
/** Fired when the server accepted queued work: screens that read the API load again. */
export const DATA_SYNCED = 'tc:data-synced'

function announcePending(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(PENDING_ACTIONS_CHANGED))
}

export function announceDataSynced(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(DATA_SYNCED))
}

type Send = (url: string, options?: RequestInit) => Promise<Response>

export interface ActionRunResult {
  sent: number
  rejected: number
  /** Still waiting (backoff, no connection, or an account that cannot write). */
  remaining: number
  /** A 403 that says the account is read-only (trial over, payment overdue). */
  readOnly?: boolean
}

let running = false

/** Delay before the next try after the `attempts`-th failure: 5 s, 10 s, 20 s ... up to 10 min. */
export function backoffMs(attempts: number): number {
  return Math.min(5_000 * 2 ** Math.max(0, attempts - 1), 600_000)
}

/**
 * The export flow (`/exports/request/`, `/exports/<id>/approve|reject|consume/`).
 * Its actions only point at each other, so they can go out past a write of
 * another module that a read-only account has to keep waiting.
 */
function isExportFlow(url: string): boolean {
  return /^\/api\/v1\/exports\//.test(pathOf(url))
}

function isDuplicateAnswer(status: number, message: string): boolean {
  return (
    (status === 400 || status === 409) &&
    /ya existe|ya est[aá]|already|duplicad|registrad/i.test(message)
  )
}

async function readBody(res: Response): Promise<unknown> {
  try {
    return await res.clone().json()
  } catch {
    return null
  }
}

/** The real id a creation answered with, whichever shape the endpoint uses. */
function createdId(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null
  const b = body as Json
  const user = b.user && typeof b.user === 'object' ? (b.user as Json) : null
  const id = user?.id ?? b.id
  return typeof id === 'string' ? id : null
}

async function replaceTempId(tempId: string, realId: string): Promise<void> {
  for (const a of await db.pending_actions.toArray()) {
    if (a.id === undefined) continue
    if (!a.url.includes(tempId) && !(a.body ?? '').includes(tempId)) continue
    await db.pending_actions.update(a.id, {
      url: a.url.split(tempId).join(realId),
      body: a.body ? a.body.split(tempId).join(realId) : a.body,
    })
  }
}

async function recordActionRejection(action: PendingAction, message: string): Promise<void> {
  await db.sync_rejections.put({
    id: `action:${action.id}`,
    model: 'action',
    record_id: String(action.id),
    operation: null,
    label: action.label,
    module: action.module,
    message,
    rejected_at: nowIso(),
  })
}

/**
 * Sends the queued actions in order. Safe to call at any time and from
 * several places: only one run goes at once.
 */
export async function processPendingActions(send: Send): Promise<ActionRunResult> {
  const result: ActionRunResult = { sent: 0, rejected: 0, remaining: 0 }
  if (running) {
    result.remaining = await db.pending_actions.count()
    return result
  }
  running = true
  try {
    // A `sending` mark left by a page that died mid-request: the answer is unknown.
    const ordered = (await db.pending_actions.toArray()).sort((a, b) => (a.id ?? 0) - (b.id ?? 0))
    // Set once the server says the account is read-only: from there on only
    // the export flow is sent, everything else waits in its place.
    let exportsOnly = false
    for (const listed of ordered) {
      if (listed.id === undefined) continue
      // Read again: an earlier action of this run may have rewritten this one
      // (a real id in place of a placeholder) or the user may have cancelled it.
      const action = await db.pending_actions.get(listed.id)
      if (!action || action.id === undefined) continue
      if (exportsOnly && !isExportFlow(action.url)) continue
      if (action.next_attempt_at && action.next_attempt_at > nowIso()) break
      const ambiguous = action.state === 'sending'
      await db.pending_actions.update(action.id, { state: 'sending' })

      let res: Response
      try {
        res = await send(action.url, {
          method: action.method,
          headers: action.body ? { 'Content-Type': 'application/json' } : undefined,
          body: action.body ?? undefined,
        })
      } catch (err) {
        if (err instanceof TypeError) {
          // No answer: keep it and try later. With the browser offline the
          // request never left; otherwise it may have reached the server, and
          // the `sending` mark makes the retry read "already exists" as done.
          const neverLeft = typeof navigator !== 'undefined' && navigator.onLine === false
          await db.pending_actions.update(action.id, {
            state: neverLeft ? 'pending' : 'sending',
            next_attempt_at: new Date(Date.now() + 30_000).toISOString(),
            last_error: 'Sin conexión con el servidor.',
          })
          break
        }
        throw err
      }

      if (res.ok) {
        const answer = action.temp_id ? await readBody(res) : null
        await db.pending_actions.delete(action.id)
        await db.sync_rejections.delete(`action:${action.id}`)
        if (action.temp_id) {
          const real = createdId(answer)
          if (real) await replaceTempId(action.temp_id, real)
        }
        await ruleFor(action.method, pathOf(action.url))
          ?.rule.sent?.()
          .catch(() => {})
        result.sent++
        continue
      }

      const body = await readBody(res)
      const message = apiErrorMessage(body) ?? `El servidor respondió ${res.status}.`

      // Not the action's fault: the session or the account cannot write now.
      if (res.status === 401) {
        await db.pending_actions.update(action.id, { state: 'pending' })
        break
      }
      if (res.status === 403 && body && typeof body === 'object' && 'billing_status' in body) {
        await db.pending_actions.update(action.id, { state: 'pending' })
        result.readOnly = true
        // An export refused as read-only (a trial that ended): nothing goes out.
        if (isExportFlow(action.url)) break
        exportsOnly = true
        continue
      }

      if (res.status >= 500 || res.status === 429 || res.status === 408) {
        const attempts = action.attempts + 1
        if (attempts >= MAX_SERVER_ATTEMPTS) {
          await db.pending_actions.delete(action.id)
          await recordActionRejection(
            action,
            'El servidor no pudo procesar este cambio después de varios intentos. Hazlo de nuevo.',
          )
          result.rejected++
          continue
        }
        await db.pending_actions.update(action.id, {
          attempts,
          state: 'pending',
          last_error: message,
          next_attempt_at: new Date(Date.now() + backoffMs(attempts)).toISOString(),
        })
        break
      }

      // A final answer. An already-gone delete, or an ambiguous creation that
      // says "already exists", means the work is done: no refusal to show.
      if (
        (action.method === 'DELETE' && res.status === 404) ||
        (ambiguous && action.method === 'POST' && isDuplicateAnswer(res.status, message))
      ) {
        await db.pending_actions.delete(action.id)
        result.sent++
        continue
      }
      await db.pending_actions.delete(action.id)
      await recordActionRejection(action, message)
      result.rejected++
    }
  } finally {
    running = false
    result.remaining = await db.pending_actions.count()
    if (result.sent + result.rejected > 0) announceDataSynced()
  }
  return result
}

/** Re-arms the actions that were waiting on a backoff (the connection is back). */
export async function retryActionsNow(): Promise<void> {
  const all = await db.pending_actions.toArray()
  for (const a of all) {
    if (a.id !== undefined && a.next_attempt_at) {
      await db.pending_actions.update(a.id, { next_attempt_at: null })
    }
  }
}

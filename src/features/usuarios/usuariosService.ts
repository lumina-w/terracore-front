import type { BackendUser, Usuario, UpdateMePayload } from './types'
import { fetchWithAuth, fetchAllPages } from '@/services/auth'

const BASE = '/api/v1/auth/users'

function normalizePosition(s: string | undefined | null): string {
  return (s ?? '').trim().toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
}

const ROLE_MAP: Record<BackendUser['role'], Usuario['rol']> = {
  admin:    'Administrador',
  operator: 'Operario',
  readonly: 'Colaborador',
}

const ROLE_MAP_INV: Record<Usuario['rol'], BackendUser['role']> = {
  'Administrador': 'admin',
  'Operario':      'operator',
  'Colaborador':   'readonly',
}

export function fromBackend(b: BackendUser): Usuario {
  return {
    _uuid:             b.id,
    id:                b.code,
    nombre:            b.full_name,
    rol:               ROLE_MAP[b.role],
    correo:            b.email,
    telefono:          b.phone,
    position:          normalizePosition(b.position),
    documento:         b.documento ?? '',
    company_direction: b.company_direction ?? '',
    farm_name:         b.farm_name ?? '',
    nit:               b.nit ?? '',
    avatar:            b.avatar ?? null,
    activo:            b.is_active,
    ultimoAcceso:      b.last_login ?? '',
    ingreso:           b.date_joined ? b.date_joined.slice(0, 10) : '',
  }
}

async function throwApiError(response: Response): Promise<never> {
  let message = String(response.status)
  try {
    const body = await response.json()
    if (typeof body === 'object' && body !== null) {
      const first = Object.values(body)[0]
      message = Array.isArray(first) ? first[0] : String(first)
    }
  } catch { /* usar status */ }
  throw new Error(message)
}

export async function getUsuarios(): Promise<Usuario[]> {
  const raw = await fetchAllPages<BackendUser>(`${BASE}/`)
  return raw.map(fromBackend)
}

export async function getMe(): Promise<Usuario> {
  const res = await fetchWithAuth(`${BASE}/me/`)
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

export async function updateMe(payload: UpdateMePayload): Promise<Usuario> {
  const body: Partial<UpdateMePayload> = {}
  if (payload.full_name         !== undefined) body.full_name         = payload.full_name
  if (payload.email             !== undefined) body.email             = payload.email
  if (payload.phone             !== undefined) body.phone             = payload.phone
  if (payload.position          !== undefined) body.position          = payload.position.trim()
  if (payload.documento         !== undefined) body.documento         = payload.documento
  if (payload.company_direction !== undefined) body.company_direction = payload.company_direction
  if (payload.farm_name         !== undefined) body.farm_name         = payload.farm_name
  if (payload.nit               !== undefined) body.nit               = payload.nit
  const res = await fetchWithAuth(`${BASE}/me/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const res = await fetchWithAuth(`${BASE}/me/change-password/`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  })
  if (!res.ok) await throwApiError(res)
}

export async function inviteUsuario(u: Usuario): Promise<{ user: Usuario; temp_password: string; email: string }> {
  const res = await fetchWithAuth(`${BASE}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      full_name:  u.nombre,
      email:      u.correo,
      role:       ROLE_MAP_INV[u.rol],
      phone:      u.telefono,
      position:          (u.position ?? '').trim(),
      documento:         u.documento ?? '',
      company_direction: u.company_direction ?? '',
    }),
  })
  if (!res.ok) await throwApiError(res)
  const data = await res.json()
  return {
    user:          fromBackend(data.user ?? data),
    temp_password: data.temp_password ?? '',
    email:         data.email ?? u.correo,
  }
}

function getCurrentUserUuid(): string {
  try {
    const t = localStorage.getItem('tc_access') ?? sessionStorage.getItem('tc_access')
    if (!t) return ''
    return JSON.parse(atob(t.split('.')[1])).user_id ?? ''
  } catch { return '' }
}

export async function updateUsuario(u: Usuario): Promise<Usuario> {
  const isSelf = u._uuid === getCurrentUserUuid()
  const body: Record<string, unknown> = {
    full_name: u.nombre,
    email:     u.correo,
    phone:     u.telefono,
    position:  (u.position ?? '').trim(),
    documento: u.documento ?? '',
  }
  if (!isSelf) {
    body.role      = ROLE_MAP_INV[u.rol]
    body.is_active = u.activo
  }
  const res = await fetchWithAuth(`${BASE}/${u._uuid}/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

export async function deleteUsuario(uuid: string): Promise<void> {
  const res = await fetchWithAuth(`${BASE}/${uuid}/`, {
    method: 'DELETE',
  })
  if (!res.ok) await throwApiError(res)
}

export async function sendResetPassword(uuid: string): Promise<void> {
  const res = await fetchWithAuth(`${BASE}/${uuid}/reset-password/`, {
    method: 'POST',
  })
  if (!res.ok) await throwApiError(res)
}

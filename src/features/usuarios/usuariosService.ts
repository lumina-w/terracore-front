import type { BackendUser, Usuario } from './types'
import { getAuthHeader } from '@/services/auth'

const BASE = '/api/v1/auth/users'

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
    _uuid:        b.id,
    id:           b.code,
    nombre:       b.full_name,
    rol:          ROLE_MAP[b.role],
    correo:       b.email,
    telefono:     b.phone,
    cargo:        b.job_title ?? '',
    documento:    b.documento ?? '',
    direccion:    b.direccion ?? '',
    farm_name:    b.farm_name ?? '',
    activo:       b.is_active,
    ultimoAcceso: b.last_login ?? '',
    ingreso:      b.date_joined ? b.date_joined.slice(0, 10) : '',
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
  const res = await fetch(`${BASE}/`, { headers: getAuthHeader() })
  if (!res.ok) await throwApiError(res)
  const data = await res.json()
  const raw: BackendUser[] = data.results ?? data
  return raw.map(fromBackend)
}

export async function getMe(): Promise<Usuario> {
  const res = await fetch(`${BASE}/me/`, { headers: getAuthHeader() })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

export async function updateMe(u: Partial<Usuario>): Promise<Usuario> {
  const body: Record<string, unknown> = {
    full_name: u.nombre,
    email:     u.correo,
    phone:     u.telefono,
    job_title: u.cargo,
  }
  if (u.cargo     !== undefined) body.cargo     = u.cargo
  if (u.documento !== undefined) body.documento = u.documento
  if (u.direccion !== undefined) body.direccion = u.direccion
  if (u.farm_name !== undefined) body.farm_name = u.farm_name
  const res = await fetch(`${BASE}/me/`, {
    method: 'PATCH',
    headers: { ...getAuthHeader(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const res = await fetch(`${BASE}/me/change-password/`, {
    method: 'POST',
    headers: { ...getAuthHeader(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  })
  if (!res.ok) await throwApiError(res)
}

export async function inviteUsuario(u: Usuario): Promise<Usuario> {
  const res = await fetch(`${BASE}/`, {
    method: 'POST',
    headers: { ...getAuthHeader(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      full_name:  u.nombre,
      email:      u.correo,
      role:       ROLE_MAP_INV[u.rol],
      phone:      u.telefono,
      job_title:  u.cargo ?? '',
    }),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

export async function updateUsuario(u: Usuario): Promise<Usuario> {
  const res = await fetch(`${BASE}/${u._uuid}/`, {
    method: 'PATCH',
    headers: { ...getAuthHeader(), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      full_name:  u.nombre,
      email:      u.correo,
      role:       ROLE_MAP_INV[u.rol],
      phone:      u.telefono,
      job_title:  u.cargo ?? '',
      is_active:  u.activo,
    }),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

export async function deleteUsuario(uuid: string): Promise<void> {
  const res = await fetch(`${BASE}/${uuid}/`, {
    method: 'DELETE',
    headers: getAuthHeader(),
  })
  if (!res.ok) await throwApiError(res)
}

export async function sendResetPassword(uuid: string): Promise<void> {
  const res = await fetch(`${BASE}/${uuid}/reset-password/`, {
    method: 'POST',
    headers: getAuthHeader(),
  })
  if (!res.ok) await throwApiError(res)
}

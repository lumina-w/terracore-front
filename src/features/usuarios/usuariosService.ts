import type { BackendUser, Usuario, UpdateMePayload } from './types'
import { toDocumentType } from '@/lib/document'
import { fetchWithAuth, fetchAllPages } from '@/services/auth'
import { throwApiError } from '@/lib/apiError'
import { cacheMerge, wasQueued } from '@/lib/pendingActions'
import { normalizeEmail } from '@/lib/email'
import { removeLocalAvatar, saveLocalAvatar, type AvatarSender } from '@/lib/localAvatar'

const BASE = '/api/v1/auth/users'

function normalizePosition(s: string | undefined | null): string {
  return (s ?? '')
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

const ROLE_MAP: Record<BackendUser['role'], Usuario['rol']> = {
  admin: 'Administrador',
  operator: 'Operario',
  readonly: 'Colaborador',
}

const ROLE_MAP_INV: Record<Usuario['rol'], BackendUser['role']> = {
  Administrador: 'admin',
  Operario: 'operator',
  Colaborador: 'readonly',
}

export function fromBackend(b: BackendUser): Usuario {
  return {
    _uuid: b.id,
    id: b.code,
    nombre: b.full_name,
    rol: ROLE_MAP[b.role],
    // A non-admin gets a reduced directory from GET auth/users/ (no email,
    // phone, document or dates), so every contact field may be missing.
    correo: b.email ?? '',
    telefono: b.phone ?? '',
    position: normalizePosition(b.position),
    documentoTipo: toDocumentType(b.documento_tipo),
    documento: b.documento ?? '',
    company_direction: b.company_direction ?? '',
    farm_name: b.farm_name ?? '',
    nit: b.nit ?? '',
    avatar: b.avatar ?? null,
    activo: b.is_active ?? true,
    ultimoAcceso: b.last_login ?? '',
    // `last_login: null` means "never signed in"; a missing key means the API does not share it.
    ultimoAccesoVisible: 'last_login' in b,
    ingreso: b.date_joined ? b.date_joined.slice(0, 10) : '',
    pending: b._pending === true ? true : undefined,
  }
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
  const body: Record<string, string> = {}
  if (payload.full_name !== undefined) body.full_name = payload.full_name.trim()
  if (payload.email !== undefined) body.email = normalizeEmail(payload.email)
  if (payload.phone !== undefined) body.phone = payload.phone.trim()
  if (payload.position !== undefined) body.position = payload.position.trim()
  if (payload.documento !== undefined) body.documento = payload.documento.trim()
  if (payload.documento_tipo !== undefined) body.documento_tipo = payload.documento_tipo
  if (payload.company_direction !== undefined)
    body.company_direction = payload.company_direction.trim()
  if (payload.nit !== undefined) body.nit = payload.nit.trim()
  if (payload.farm_name !== undefined) body.farm_name = payload.farm_name.trim()
  const res = await fetchWithAuth(`${BASE}/me/`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) await throwApiError(res)
  return fromBackend(await res.json())
}

/** What POST auth/users/ answers: the invited user never gets a password here. */
export type InvitationResult = {
  user: Usuario
  email: string
  /** False when the user was created but the email with the access link failed. */
  invitationSent: boolean
  detail: string
  /** True when there was no connection: the invitation is saved and the email goes out when it syncs. */
  queued: boolean
}

export async function inviteUsuario(u: Usuario): Promise<InvitationResult> {
  const body: Record<string, unknown> = {
    full_name: u.nombre,
    email: u.correo,
    role: ROLE_MAP_INV[u.rol],
    phone: u.telefono,
    position: (u.position ?? '').trim(),
    documento: u.documento ?? '',
  }
  if (u.documento && u.documentoTipo) body.documento_tipo = u.documentoTipo
  // The backend accepts the joining date only on create (UserCreateSerializer).
  if (u.ingreso) body.date_joined = u.ingreso
  const res = await fetchWithAuth(`${BASE}/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) await throwApiError(res)
  const data = await res.json()
  const invitationSent = data.invitation_sent !== false
  return {
    user: fromBackend(data.user ?? data),
    email: data.email ?? u.correo,
    queued: wasQueued(res),
    invitationSent,
    detail:
      typeof data.detail === 'string' && data.detail
        ? data.detail
        : invitationSent
          ? `Enviamos a ${u.correo} un enlace para crear su contraseña.`
          : 'Usuario creado, pero no pudimos enviar el correo.',
  }
}

function getCurrentUserUuid(): string {
  try {
    const t = localStorage.getItem('tc_access') ?? sessionStorage.getItem('tc_access')
    if (!t) return ''
    return JSON.parse(atob(t.split('.')[1])).user_id ?? ''
  } catch {
    return ''
  }
}

export async function updateUsuario(u: Usuario): Promise<Usuario> {
  const isSelf = u._uuid === getCurrentUserUuid()
  // No company_direction: it is the company's address, edited from the admin's
  // profile (PATCH auth/users/me/), and the user serializers never accepted it.
  // No date_joined either: the backend only takes it on create.
  const body: Record<string, unknown> = {
    full_name: u.nombre,
    email: u.correo,
    phone: u.telefono,
    position: (u.position ?? '').trim(),
    documento: u.documento ?? '',
  }
  if (u.documento && u.documentoTipo) body.documento_tipo = u.documentoTipo
  if (!isSelf) {
    body.role = ROLE_MAP_INV[u.rol]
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

/** The backend refuses a photo above this size (`POST auth/users/me/avatar/`). */
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024
export const AVATAR_ACCEPT = 'image/jpeg,image/png,image/webp'

const startsWith = (bytes: Uint8Array, sig: number[], offset = 0) =>
  sig.every((b, i) => bytes[offset + i] === b)

/**
 * Checks a photo before sending it: the size and the real type, read from the first
 * bytes (JPEG, PNG or WEBP), never from the name or the type the browser guesses. The
 * backend checks the same and re-encodes the image, so this only saves a useless upload.
 */
async function fileKind(file: File): Promise<'image' | 'pdf' | null> {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const jpeg = startsWith(head, [0xff, 0xd8, 0xff])
  const png = startsWith(head, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const webp =
    startsWith(head, [0x52, 0x49, 0x46, 0x46]) && startsWith(head, [0x57, 0x45, 0x42, 0x50], 8)
  if (jpeg || png || webp) return 'image'
  if (startsWith(head, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf'
  return null
}

export async function avatarFileError(file: File): Promise<string | null> {
  if (file.size > AVATAR_MAX_BYTES) return 'La foto pesa más de 2 MB.'
  if (file.size === 0) return 'Sube una foto JPG, PNG o WEBP.'
  return (await fileKind(file)) === 'image' ? null : 'Sube una foto JPG, PNG o WEBP.'
}

/**
 * Sends the photo change to the server (a Blob uploads it, null removes it) and
 * answers the new url. A network failure rejects with the `TypeError` as is, so
 * `flushLocalAvatar` keeps the change pending for the next connection.
 */
export const sendAvatar: AvatarSender = async (blob) => {
  const init: RequestInit = { method: blob ? 'POST' : 'DELETE' }
  if (blob) {
    const form = new FormData()
    form.append('avatar', blob, blob instanceof File ? blob.name : 'avatar')
    init.body = form
  }
  const res = await fetchWithAuth(`${BASE}/me/avatar/`, init)
  if (!res.ok) await throwApiError(res)
  const me = (await res.json()) as BackendUser
  const avatar = me.avatar ?? null
  // The saved profile and team list must show the new photo on the next offline open.
  await cacheMerge(`${BASE}/me/`, { avatar }).catch(() => {})
  window.dispatchEvent(new CustomEvent('tc:profile-updated'))
  return avatar
}

/**
 * Saves the signed-in user's own photo on this device and sends it now or, without a
 * connection, as soon as there is one. It shows right away either way.
 */
export function uploadAvatar(file: File): Promise<void> {
  return saveLocalAvatar(file, sendAvatar)
}

export function deleteAvatar(): Promise<void> {
  return removeLocalAvatar(sendAvatar)
}

/** The backend refuses a verification document above this size. */
export const VERIFICATION_MAX_BYTES = 5 * 1024 * 1024
export const VERIFICATION_IMAGE_ACCEPT = AVATAR_ACCEPT
export const VERIFICATION_RUT_ACCEPT = `${AVATAR_ACCEPT},application/pdf`

/**
 * Checks a document before sending it: at most 5 MB and, by its first bytes, a JPEG, PNG or
 * WEBP photo (the RUT may also be a PDF).
 */
export async function verificationFileError(file: File, allowPdf: boolean): Promise<string | null> {
  const typeMsg = allowPdf
    ? 'Sube el RUT en PDF o como foto JPG, PNG o WEBP.'
    : 'Sube una foto JPG, PNG o WEBP del documento.'
  if (file.size > VERIFICATION_MAX_BYTES) return 'El archivo pesa más de 5 MB.'
  if (file.size === 0) return typeMsg
  const kind = await fileKind(file)
  return kind === 'image' || (allowPdf && kind === 'pdf') ? null : typeMsg
}

export type VerificationStatus = {
  status: 'none' | 'pending' | 'approved' | 'rejected'
  submitted_at: string | null
  reviewed_at: string | null
  rejection_reason: string
  identity_verified: boolean
  company_verified: boolean
}

const VERIFICATION_URL = '/api/v1/auth/verification/'

export async function getVerification(): Promise<VerificationStatus> {
  const res = await fetchWithAuth(VERIFICATION_URL)
  if (!res.ok) await throwApiError(res)
  return res.json()
}

/** Sends the documents for manual review. Not queued offline: the files would sit in IndexedDB. */
export async function submitVerification(files: {
  idFront: File
  idBack: File
  rut: File | null
}): Promise<VerificationStatus> {
  const form = new FormData()
  form.append('id_front', files.idFront)
  form.append('id_back', files.idBack)
  if (files.rut) form.append('rut', files.rut)
  form.append('consent', 'true')
  let res: Response
  try {
    res = await fetchWithAuth(VERIFICATION_URL, { method: 'POST', body: form })
  } catch (e) {
    if (e instanceof TypeError) {
      throw new Error('Necesitas conexión para enviar los documentos.', { cause: e })
    }
    throw e
  }
  if (!res.ok) await throwApiError(res)
  return res.json()
}

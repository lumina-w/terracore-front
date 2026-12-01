import type { DocumentType } from '@/lib/document'

export type BackendUser = {
  id: string
  code: string
  full_name: string
  role: 'admin' | 'operator' | 'readonly'
  // Only admins get the contact fields and dates from GET auth/users/; the
  // reduced directory other roles receive leaves them out.
  email?: string
  phone?: string
  position?: string
  documento_tipo?: string
  documento?: string
  notes?: string
  company_direction?: string
  farm_name?: string
  nit?: string
  avatar?: string | null
  is_active: boolean
  created_at?: string
  date_joined?: string
  last_login?: string | null
  must_change_password?: boolean
  /** False for an account created with Google that never set a password; absent on an older backend. */
  has_usable_password?: boolean
  /** Set by the offline queue on a user whose invitation or edit has not been sent. */
  _pending?: boolean
}

/** Payload enviado a PATCH /auth/users/me/ */
export type UpdateMePayload = {
  full_name?: string
  email?: string
  phone?: string
  position?: string
  documento_tipo?: string
  documento?: string
  notes?: string
  company_direction?: string
  nit?: string
  farm_name?: string
}

/** Estado del formulario en ProfileModal */
export type ProfileDraft = {
  nombre: string
  correo: string
  rol: string
  phone: string
  position: string
  documento_tipo: DocumentType | ''
  documento: string
  notes: string
  company_direction: string
  nit: string
  farm_name: string
}

export type Usuario = {
  _uuid: string
  id: string
  nombre: string
  rol: 'Administrador' | 'Operario' | 'Colaborador'
  correo: string
  telefono: string
  position: string
  /** `CC` or `CE`; empty for a document saved before types existed. */
  documentoTipo?: DocumentType | ''
  documento: string
  notas?: string
  company_direction: string
  farm_name: string
  nit: string
  avatar: string | null
  activo: boolean
  ultimoAcceso: string
  /** False when the API sent no `last_login` at all (reduced directory of non-admins). */
  ultimoAccesoVisible?: boolean
  ingreso: string
  createdAt?: string
  /** True while a change of this user waits in the queue of deferred actions. */
  pending?: boolean
}

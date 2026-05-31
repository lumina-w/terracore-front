export type BackendUser = {
  id: string
  code: string
  full_name: string
  email: string
  role: 'admin' | 'operator' | 'readonly'
  phone: string
  position?: string
  documento?: string
  company_direction?: string
  farm_name?: string
  nit?: string
  avatar?: string | null
  is_active: boolean
  date_joined: string
  last_login: string | null
}

export type Usuario = {
  _uuid: string
  id: string
  nombre: string
  rol: 'Administrador' | 'Operario' | 'Colaborador'
  correo: string
  telefono: string
  position: string
  documento: string
  company_direction: string
  farm_name: string
  nit: string
  avatar: string | null
  activo: boolean
  ultimoAcceso: string
  ingreso: string
}

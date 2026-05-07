export type BackendUser = {
  id: string
  code: string
  full_name: string
  email: string
  role: 'admin' | 'operator' | 'readonly'
  phone: string
  is_active: boolean
  date_joined: string
  last_login: string | null
}

export type Usuario = {
  _uuid: string
  id: string
  nombre: string
  rol: 'Administrador' | 'Operario' | 'Solo lectura'
  correo: string
  telefono: string
  activo: boolean
  ultimoAcceso: string
  ingreso: string
}

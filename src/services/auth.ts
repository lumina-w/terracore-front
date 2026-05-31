const BASE_URL = import.meta.env.VITE_API_URL as string;

export class AuthError extends Error {
  readonly status: number;
  readonly fields?: Record<string, string>;
  constructor(status: number, message: string, fields?: Record<string, string>) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
    this.fields = fields;
  }
}

function parseErrorMessage(status: number, body: Record<string, unknown>): string {
  if (status === 401) return 'Correo o contraseña incorrectos.';
  if (status >= 500) return 'Error del servidor. Intenta más tarde.';

  const detail = body.detail;
  if (typeof detail === 'string') return detail;

  const firstValue = Object.values(body)[0]
  if (firstValue !== undefined) {
    return Array.isArray(firstValue) ? String(firstValue[0]) : String(firstValue)
  }

  return 'Datos inválidos. Verifica los campos.';
}

export async function loginUser(
  email: string,
  password: string,
): Promise<{ access: string; refresh: string; must_change_password?: boolean }> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/auth/login/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
  } catch {
    throw new AuthError(0, 'Sin conexión. Verifica tu red.');
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const code = typeof body.code === 'string' ? body.code : undefined;
    const message = code === 'no_active_account'
      ? 'ACCOUNT_INACTIVE'
      : parseErrorMessage(res.status, body);
    throw new AuthError(res.status, message);
  }
  return body;
}

export async function registerUser(
  fullName: string,
  email: string,
  password: string,
  farmName: string,
  licenseCode = '',
  phone = '',
  position = '',
  documento = '',
  company_direction = '',
  nit = '',
  nombreLegal = '',
): Promise<{ detail: string }> {
  let res: Response;
  try {
    const body: Record<string, string> = {
      full_name: fullName,
      email,
      password,
      farm_name: farmName,
    }
    if (phone)              body.phone         = phone
    if (position)           body.position           = position
    if (documento)          body.documento          = documento
    if (company_direction)  body.company_direction  = company_direction
    if (nit)                body.nit           = nit
    if (nombreLegal)        body.nombre_legal  = nombreLegal
    if (licenseCode.trim()) body.license_code  = licenseCode.trim().toUpperCase()
    res = await fetch(`${BASE_URL}/auth/register/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AuthError(0, 'Sin conexión. Verifica tu red.');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fields: Record<string, string> = {};
    for (const [k, v] of Object.entries(data)) {
      if (k !== 'detail') fields[k] = Array.isArray(v) ? String(v[0]) : String(v);
    }
    throw new AuthError(
      res.status,
      parseErrorMessage(res.status, data),
      Object.keys(fields).length ? fields : undefined,
    );
  }
  return data;
}

export async function confirmEmail(
  email: string,
  code: string,
): Promise<{ access: string; refresh: string }> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/auth/confirm-email/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code }),
    });
  } catch {
    throw new AuthError(0, 'Sin conexión. Verifica tu red.');
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new AuthError(res.status, parseErrorMessage(res.status, body));
  return body;
}

export async function googleLoginUser(
  idToken: string,
): Promise<{ access: string; refresh: string }> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/auth/google/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id_token: idToken }),
    });
  } catch {
    throw new AuthError(0, 'Sin conexión. Verifica tu red.');
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new AuthError(res.status, parseErrorMessage(res.status, body));
  return body;
}

function getToken(key: string): string | null {
  return localStorage.getItem(key) ?? sessionStorage.getItem(key);
}

export function saveTokens(access: string, refresh: string, remember = true): void {
  const storage = remember ? localStorage : sessionStorage;
  storage.setItem('tc_access', access);
  storage.setItem('tc_refresh', refresh);
  if (remember) {
    sessionStorage.removeItem('tc_access');
    sessionStorage.removeItem('tc_refresh');
  } else {
    localStorage.removeItem('tc_access');
    localStorage.removeItem('tc_refresh');
  }
}

export function getStoredToken(): string | null {
  return getToken('tc_access');
}

export function clearTokens(): void {
  localStorage.removeItem('tc_access');
  localStorage.removeItem('tc_refresh');
  sessionStorage.removeItem('tc_access');
  sessionStorage.removeItem('tc_refresh');
}

export function getAuthHeader(): { Authorization: string } | Record<string, never> {
  const token = getToken('tc_access');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function forgotPasswordUser(
  email: string,
): Promise<{ detail: string }> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/auth/forgot-password/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
  } catch {
    throw new AuthError(0, 'Sin conexión. Verifica tu red.');
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new AuthError(res.status, parseErrorMessage(res.status, body));
  return body;
}

export async function resetPassword(
  token: string,
  newPassword: string,
): Promise<{ detail: string }> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/auth/reset-password/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, new_password: newPassword }),
    });
  } catch {
    throw new AuthError(0, 'Sin conexión. Verifica tu red.');
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new AuthError(res.status, parseErrorMessage(res.status, body));
  return body;
}

export async function acceptInvitation(
  token: string,
  password: string,
): Promise<{ user: Record<string, unknown>; access: string; refresh: string }> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/auth/accept-invitation/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, new_password: password }),
    });
  } catch {
    throw new Error('Sin conexión. Verifica tu red.');
  }
  const body = await res.json().catch(() => ({}));
  if (res.status !== 200) {
    throw new Error(
      typeof body?.detail === 'string' ? body.detail : 'Error al activar la cuenta.'
    );
  }
  return body;
}

export async function apiFetch(input: RequestInfo, init?: RequestInit): Promise<Response> {
  const headers = { ...(init?.headers ?? {}), ...getAuthHeader() }
  let res = await fetch(input, { ...init, headers })
  if (res.status === 401) {
    const refresh = getToken('tc_refresh')
    if (refresh) {
      const refreshRes = await fetch(`${BASE_URL}/auth/refresh/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh }),
      })
      if (refreshRes.ok) {
        const { access } = await refreshRes.json()
        const inLocal = !!localStorage.getItem('tc_refresh')
        ;(inLocal ? localStorage : sessionStorage).setItem('tc_access', access)
        const retryHeaders = { ...(init?.headers ?? {}), ...getAuthHeader() }
        res = await fetch(input, { ...init, headers: retryHeaders })
      } else {
        clearTokens()
        window.location.href = '/login'
      }
    } else {
      clearTokens()
      window.location.href = '/login'
    }
  }
  return res
}

export async function refreshAccessToken(): Promise<boolean> {
  try {
    const refresh = getToken('tc_refresh')
    if (!refresh) return false
    const res = await fetch(`${BASE_URL}/auth/refresh/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh }),
    })
    if (!res.ok) return false
    const data = await res.json()
    const inLocal = !!localStorage.getItem('tc_refresh')
    ;(inLocal ? localStorage : sessionStorage).setItem('tc_access', data.access)
    return true
  } catch {
    return false
  }
}

export async function fetchAllPages<T>(firstUrl: string): Promise<T[]> {
  const firstRes = await fetchWithAuth(firstUrl)
  if (!firstRes.ok) throw new Error(String(firstRes.status))
  const firstData = await firstRes.json()

  const firstPage: T[] = Array.isArray(firstData) ? firstData : (firstData.results ?? [])
  const total: number = firstData.count ?? firstPage.length

  if (!firstData.next || firstPage.length >= total) {
    return firstPage
  }

  const pageSize = firstPage.length
  const totalPages = Math.ceil(total / pageSize)

  // Convert backend's absolute next URL to a relative base path (strips page param)
  let basePath: string
  try {
    const parsed = new URL(firstData.next as string)
    const params = new URLSearchParams(parsed.search)
    params.delete('page')
    basePath = parsed.pathname + (params.toString() ? `?${params.toString()}&` : '?')
  } catch {
    // Fallback: derive from firstUrl
    const u = new URL(firstUrl, 'http://x')
    const params = new URLSearchParams(u.search)
    params.delete('page')
    basePath = u.pathname + (params.toString() ? `?${params.toString()}&` : '?')
  }

  const rest = await Promise.all(
    Array.from({ length: totalPages - 1 }, (_, i) => {
      const url = `${basePath}page=${i + 2}`
      return fetchWithAuth(url)
        .then(r => {
          if (!r.ok) console.error(`[fetchAllPages] page ${i + 2} failed: ${r.status} ${url}`)
          return r.ok ? r.json() : { results: [] as T[] }
        })
        .then((d: { results?: T[] }) => (Array.isArray(d) ? d : (d.results ?? [])) as T[])
    })
  )

  return [...firstPage, ...rest.flat()]
}

export async function fetchWithAuth(
  url: string,
  options: RequestInit = {}
): Promise<Response> {
  const makeHeaders = () => ({
    ...getAuthHeader(),
    ...(options.headers as Record<string, string> ?? {}),
  })

  let res = await fetch(url, { ...options, headers: makeHeaders() })

  if (res.status === 401) {
    const refreshed = await refreshAccessToken()
    if (refreshed) {
      res = await fetch(url, { ...options, headers: makeHeaders() })
    } else {
      clearTokens()
      window.location.href = '/login'
      return res
    }
  }

  return res
}

export async function changePassword(
  oldPassword: string,
  newPassword: string,
): Promise<{ detail: string }> {
  const res = await fetchWithAuth(`${BASE_URL}/auth/users/me/change-password/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      current_password: oldPassword,
      new_password:     newPassword,
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new AuthError(res.status, parseErrorMessage(res.status, body));
  return body;
}

export async function logoutUser(): Promise<void> {
  const refresh = getToken("tc_refresh");
  const headers = { "Content-Type": "application/json", ...getAuthHeader() };
  if (refresh) {
    await fetch(`${BASE_URL}/auth/logout/`, {
      method: "POST",
      headers,
      body: JSON.stringify({ refresh }),
    }).catch(() => {});
  }
  clearTokens();
}

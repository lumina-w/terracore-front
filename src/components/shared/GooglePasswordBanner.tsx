import { useCallback, useEffect, useState } from 'react'
import { StatusBanner } from '@/components/ui/status-banner'
import { fetchWithAuth } from '@/services/auth'

/**
 * Account-wide strip shown to users who signed in with Google and have not set a
 * password yet (`has_usable_password === false`). Disappears once a password is created.
 */
export function GooglePasswordBanner() {
  const [needsPassword, setNeedsPassword] = useState(false)

  const checkPasswordStatus = useCallback(() => {
    fetchWithAuth('/api/v1/auth/users/me/')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.has_usable_password === 'boolean') {
          setNeedsPassword(!data.has_usable_password)
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    checkPasswordStatus()
    window.addEventListener('tc:profile-updated', checkPasswordStatus)
    return () => window.removeEventListener('tc:profile-updated', checkPasswordStatus)
  }, [checkPasswordStatus])

  if (!needsPassword) return null

  return (
    <StatusBanner
      tone="brand"
      icon="key-round"
      actions={[
        {
          label: 'Agregar contraseña',
          icon: 'arrow-right',
          onClick: () =>
            window.dispatchEvent(
              new CustomEvent('tc:open-profile', { detail: { highlightPasswordTab: true } }),
            ),
        },
      ]}
    >
      Iniciaste sesión con Google. Agrega una contraseña en tu perfil para ingresar también con tu
      correo.
    </StatusBanner>
  )
}

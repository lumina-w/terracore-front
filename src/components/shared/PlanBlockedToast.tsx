import { useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useToast } from '@/hooks/useToast'

export function PlanBlockedToast() {
  const location = useLocation()
  const navigate = useNavigate()
  const showToast = useToast()

  useEffect(() => {
    const blocked = (location.state as Record<string, string> | null)?.planBlockedMsg
    if (blocked) {
      showToast(blocked, 'error')
      navigate(location.pathname, { replace: true, state: {} })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state])

  return null
}

import { useState, useEffect } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Icon } from '@/components/ui/icon'

export function PlanBlockedToast() {
  const location = useLocation()
  const navigate = useNavigate()
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    const blocked = (location.state as Record<string, string> | null)?.planBlockedMsg
    if (blocked) {
      setMsg(blocked)
      navigate(location.pathname, { replace: true, state: {} })
      const t = setTimeout(() => setMsg(null), 3000)
      return () => clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.state])

  if (!msg) return null
  return (
    <div
      role="alert"
      className="fixed top-4 right-4 z-[500] bg-red-900 text-white text-sm px-4 py-3 rounded-lg shadow-lg flex items-center gap-2 pointer-events-none animate-tc-fade-up"
    >
      <Icon name="triangle-alert" size={16} />
      {msg}
    </div>
  )
}

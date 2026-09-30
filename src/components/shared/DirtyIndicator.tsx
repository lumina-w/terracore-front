interface DirtyIndicatorProps {
  isDirty?: boolean
}

export function DirtyIndicator({ isDirty }: DirtyIndicatorProps) {
  if (!isDirty) return null

  return (
    <span
      className="ml-1.5 inline-block size-2 shrink-0 rounded-pill bg-warning-dot"
      title="Pendiente de sincronizar"
      aria-label="Pendiente de sincronizar"
    />
  )
}

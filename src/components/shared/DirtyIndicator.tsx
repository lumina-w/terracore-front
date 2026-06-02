interface DirtyIndicatorProps {
  isDirty?: boolean;
}

export function DirtyIndicator({ isDirty }: DirtyIndicatorProps) {
  if (!isDirty) return null;

  return (
    <span
      className="inline-block w-2 h-2 rounded-full bg-orange-500 shrink-0 ml-1.5"
      title="Pendiente de sincronizar"
      aria-label="Pendiente de sincronizar"
    />
  );
}

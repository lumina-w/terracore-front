import React from 'react'
import { TextAction } from '@/components/ui/text-action'

/** A centred line "question + action": "¿Primera vez en TerraCore? Crea tu cuenta". */
export function InlinePrompt({
  text,
  action,
  icon,
  onClick,
}: {
  text: React.ReactNode
  action: React.ReactNode
  icon?: React.ReactNode
  onClick: () => void
}) {
  return (
    <p className="mt-5 flex flex-wrap items-center justify-center gap-x-1.5 text-sm text-muted-foreground">
      {text}
      <TextAction onClick={onClick} icon={icon}>
        {action}
      </TextAction>
    </p>
  )
}

import * as Icons from 'lucide-react'
import type { LucideProps } from 'lucide-react'
import React from 'react'

type IconProps = {
  name: string
  size?: number
  strokeWidth?: number
  color?: string
  decorative?: boolean
  label?: string
} & Omit<LucideProps, 'ref' | 'size' | 'strokeWidth' | 'color'>

function toPascalCase(name: string) {
  return name
    .split('-')
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join('')
}

export function Icon({
  name,
  size = 16,
  strokeWidth = 1.75,
  color = 'currentColor',
  decorative = true,
  label,
  ...rest
}: IconProps) {
  const C = (Icons as unknown as Record<string, React.ComponentType<LucideProps>>)[
    toPascalCase(name)
  ]
  if (!C) return null
  return (
    <C
      size={size}
      strokeWidth={strokeWidth}
      color={color}
      aria-hidden={decorative || undefined}
      aria-label={!decorative ? label : undefined}
      {...rest}
    />
  )
}

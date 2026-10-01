import {
  CO,
  AR,
  BO,
  BR,
  CL,
  CR,
  CU,
  EC,
  SV,
  GT,
  HN,
  MX,
  NI,
  PA,
  PY,
  PE,
  DO,
  UY,
  VE,
  US,
  CA,
  PR,
  ES,
  DE,
  AU,
  BE,
  CN,
  KR,
  AE,
  FR,
  IN,
  IL,
  IT,
  JP,
  NZ,
  NL,
  PT,
  GB,
  RU,
  ZA,
  CH,
  TR,
} from 'country-flag-icons/react/3x2'
import type { FlagComponent } from 'country-flag-icons/react/3x2'

import { cn } from '@/lib/utils'

/**
 * Flags are bundled SVG components (`country-flag-icons`), not emoji: Windows draws the regional
 * indicator letters of an emoji flag as "CO", and the app has to work offline, so nothing is
 * fetched. Only the countries of the phone selector are imported, so the rest are tree-shaken.
 */
const FLAGS: Record<string, FlagComponent> = {
  CO,
  AR,
  BO,
  BR,
  CL,
  CR,
  CU,
  EC,
  SV,
  GT,
  HN,
  MX,
  NI,
  PA,
  PY,
  PE,
  DO,
  UY,
  VE,
  US,
  CA,
  PR,
  ES,
  DE,
  AU,
  BE,
  CN,
  KR,
  AE,
  FR,
  IN,
  IL,
  IT,
  JP,
  NZ,
  NL,
  PT,
  GB,
  RU,
  ZA,
  CH,
  TR,
}

export function Flag({ iso, className }: { iso: string; className?: string }) {
  const Svg = FLAGS[iso]
  if (!Svg) return <span aria-hidden="true" className={cn('inline-block h-3.5 w-5', className)} />
  return (
    <Svg
      aria-hidden="true"
      focusable="false"
      className={cn(
        'h-3.5 w-5 shrink-0 rounded-[2px] shadow-[0_0_0_1px_rgba(0,0,0,0.12)]',
        className,
      )}
    />
  )
}

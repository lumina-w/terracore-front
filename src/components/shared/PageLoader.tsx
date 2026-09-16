import { cn } from '@/lib/utils'

export function PageLoader({ visible }: { visible: boolean }) {
  if (!visible) return null
  return (
    <div
      className={cn(
        'fixed inset-0 z-[300] flex items-center justify-center',
        'bg-background/70 backdrop-blur-[2px]',
      )}
    >
      <div className="relative w-12 h-12">
        {/* Anillo exterior — verde primario */}
        <div className="absolute inset-0 rounded-full border-4 border-primary/20 border-t-primary animate-spin" />
        {/* Anillo interior — naranja de marca */}
        <div className="absolute inset-2 rounded-full border-4 border-orange-200 border-b-orange-500 animate-spin [animation-direction:reverse] [animation-duration:600ms]" />
      </div>
    </div>
  )
}

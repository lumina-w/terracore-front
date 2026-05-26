import { useState, useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'

interface ExpandableNoteProps {
  note: string | null
  onEdit: () => void
  canWrite: boolean
}

export function ExpandableNote({ note, onEdit, canWrite }: ExpandableNoteProps) {
  const [expanded, setExpanded] = useState(false)
  const [overflows, setOverflows] = useState(false)
  const textRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (expanded) return
    const id = requestAnimationFrame(() => {
      const el = textRef.current
      if (!el) return
      setOverflows(el.scrollHeight > el.clientHeight + 2)
    })
    return () => cancelAnimationFrame(id)
  }, [note, expanded])

  if (!note) {
    return (
      <button
        type="button"
        onClick={canWrite ? onEdit : undefined}
        className={cn(
          'text-xs text-left w-full',
          canWrite ? 'text-gray-400 italic hover:text-primary cursor-pointer' : 'text-gray-400 italic cursor-default',
        )}
      >
        {canWrite ? 'Agregar nota…' : '—'}
      </button>
    )
  }

  return (
    <div>
      <button
        type="button"
        onClick={canWrite ? onEdit : undefined}
        className={cn(
          'text-xs text-left w-full break-words',
          canWrite ? 'text-gray-700 hover:text-primary cursor-pointer' : 'text-gray-700 cursor-default',
        )}
      >
        <span ref={textRef} className={cn('block break-words overflow-hidden transition-[max-height] duration-300 ease-in-out', expanded ? 'max-h-[600px]' : 'max-h-[3em]')}>
          {note}
        </span>
      </button>
      {(overflows || expanded) && (
        <button
          type="button"
          onClick={() => setExpanded(e => !e)}
          className="text-xs text-primary hover:underline mt-0.5 cursor-pointer"
        >
          {expanded ? 'Ver menos' : 'Ver más'}
        </button>
      )}
    </div>
  )
}

import { useState, useEffect, useRef } from 'react'
import { cn } from '@/lib/utils'

interface ExpandableNoteProps {
  note: string | null
  onEdit?: () => void
  canWrite?: boolean
}

export function ExpandableNote({ note, onEdit, canWrite = false }: ExpandableNoteProps) {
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
    if (canWrite && onEdit) {
      return (
        <button
          type="button"
          onClick={onEdit}
          className="text-xs text-left w-full text-gray-400 italic hover:text-primary cursor-pointer"
        >
          Agregar nota…
        </button>
      )
    }
    return <span className="text-xs text-muted-foreground">—</span>
  }

  return (
    <div>
      {canWrite && onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          className="text-xs text-left w-full break-words text-gray-700 hover:text-primary cursor-pointer"
        >
          <span
            ref={textRef}
            className={cn(
              'block break-words overflow-hidden transition-[max-height] duration-300 ease-in-out',
              expanded ? 'max-h-[600px]' : 'max-h-[3em]',
            )}
          >
            {note}
          </span>
        </button>
      ) : (
        <span
          ref={textRef}
          className={cn(
            'block break-words overflow-hidden text-xs text-muted-foreground transition-[max-height] duration-300 ease-in-out',
            expanded ? 'max-h-[600px]' : 'max-h-[3em]',
          )}
        >
          {note}
        </span>
      )}
      {(overflows || expanded) && (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          className="text-xs text-primary hover:underline mt-0.5 cursor-pointer"
        >
          {expanded ? 'Ver menos' : 'Ver más'}
        </button>
      )}
    </div>
  )
}

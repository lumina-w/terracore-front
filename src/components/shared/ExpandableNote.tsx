import { useState, useEffect, useRef } from 'react'
import { ChevronDown, ChevronUp, NotebookPen } from 'lucide-react'
import { cn } from '@/lib/utils'
import { TextAction } from '@/components/ui/text-action'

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
        <TextAction
          onClick={onEdit}
          icon={<NotebookPen size={13} strokeWidth={1.75} aria-hidden />}
          className="text-xs font-medium"
        >
          Agregar nota…
        </TextAction>
      )
    }
    return <span className="text-xs text-muted-foreground">-</span>
  }

  return (
    <div>
      {canWrite && onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          className="w-full cursor-pointer text-left text-xs break-words text-foreground hover:text-accent-700"
        >
          <span
            ref={textRef}
            className={cn(
              'block overflow-hidden break-words italic transition-[max-height] duration-300 ease-in-out',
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
            'block overflow-hidden break-words text-xs italic text-muted-foreground transition-[max-height] duration-300 ease-in-out',
            expanded ? 'max-h-[600px]' : 'max-h-[3em]',
          )}
        >
          {note}
        </span>
      )}
      {(overflows || expanded) && (
        <TextAction
          onClick={() => setExpanded((e) => !e)}
          icon={
            expanded ? (
              <ChevronUp size={12} strokeWidth={1.75} aria-hidden />
            ) : (
              <ChevronDown size={12} strokeWidth={1.75} aria-hidden />
            )
          }
          className="mt-0.5 text-xs"
        >
          {expanded ? 'Ver menos' : 'Ver más'}
        </TextAction>
      )}
    </div>
  )
}

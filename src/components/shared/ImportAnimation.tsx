import { useEffect, useRef, useState } from 'react'
import { Icon } from '@/components/ui/icon'
import { registerImportAnimation } from '@/lib/importAnimation'

/** Time between two rows of the feed. */
const TICK_MS = 30
/** The feed never takes more ticks than this, however long the file. */
const MAX_TICKS = 60
/** Rows kept visible at the bottom of the feed. */
const VISIBLE = 5

/**
 * The live feed of an import: the valid rows appear one by one with a check while the
 * import runs. Online the server answers the whole file at once, so the feed advances
 * on its own and waits on the last row until the page says the import is done
 * (`finishImportAnimation`); offline, `realDone` (rows saved on the device) holds it back
 * to the true count. Any module whose import modal is `CsvImportModal` gets it.
 */
export function ImportAnimation({
  labels,
  realDone,
}: {
  /** One label per row being imported ("INS-001 · Concentrado"). */
  labels: string[]
  /** Rows really saved so far, when the import can count them; null otherwise. */
  realDone: number | null
}) {
  const total = labels.length
  const [shown, setShown] = useState(0)
  const [finished, setFinished] = useState(false)
  const waiters = useRef<(() => void)[]>([])
  const state = useRef({ shown: 0, finished: false })
  state.current = { shown, finished }

  const release = () => {
    waiters.current.forEach((resolve) => resolve())
    waiters.current = []
  }

  useEffect(() => {
    registerImportAnimation({
      finish: () =>
        new Promise<void>((resolve) => {
          if (state.current.finished && state.current.shown >= total) return resolve()
          waiters.current.push(resolve)
          setFinished(true)
        }),
    })
    return () => {
      registerImportAnimation(null)
      release()
    }
  }, [total])

  const cap = finished ? total : realDone !== null ? Math.min(realDone, total) : total - 1
  const step = Math.max(1, Math.ceil(total / MAX_TICKS))

  useEffect(() => {
    if (shown >= cap) {
      if (finished && shown >= total) release()
      return
    }
    const t = setTimeout(() => setShown((s) => Math.min(cap, s + step)), TICK_MS)
    return () => clearTimeout(t)
  }, [shown, cap, finished, total, step])

  const visible = labels.slice(Math.max(0, shown - VISIBLE), shown)

  return (
    <div
      className="mb-3.5 flex flex-col gap-2 rounded-xl border border-border bg-background px-3.5 py-3"
      data-testid="import-animation"
    >
      <p className="m-0 text-xs font-semibold text-foreground" aria-live="polite">
        {shown} de {total} {total === 1 ? 'fila agregada' : 'filas agregadas'}
      </p>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {visible.map((label, i) => (
          <li
            key={`${shown - visible.length + i}-${label}`}
            className="flex items-center gap-2 text-xs text-muted-foreground animate-tc-fade-up"
          >
            <Icon name="circle-check" size={14} className="shrink-0 text-success" />
            <span className="truncate">{label}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

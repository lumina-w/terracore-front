import { describe, expect, it } from 'vitest'
import { applyTableControls, notesCol } from '@/components/shared/useTableControls'

type Row = { id: string; note: string | null }
const rows: Row[] = [
  { id: 'a', note: 'Vacunada en la mañana' },
  { id: 'b', note: 'Cojea de la pata trasera' },
  { id: 'c', note: null },
]

describe('notesCol', () => {
  it('is a text search, never a list of options', () => {
    const c = notesCol<Row>('notas', (r) => r.note)
    expect(c).toMatchObject({ key: 'notas', label: 'Notas', filter: 'text' })
    expect(c.options).toBeUndefined()
  })

  it('filters on what the note contains, ignoring case and accents', () => {
    const columns = [notesCol<Row>('notas', (r) => r.note)]
    const out = applyTableControls(rows, columns, { notas: 'MANANA' }, null, 'asc')
    expect(out.map((r) => r.id)).toEqual(['a'])
  })

  it('keeps its own label for a note of exit or closure', () => {
    expect(notesCol<Row>('close_note', (r) => r.note, 'Nota de cierre').label).toBe(
      'Nota de cierre',
    )
  })
})

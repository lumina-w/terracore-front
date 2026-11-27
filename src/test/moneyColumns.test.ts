import { describe, it, expect } from 'vitest'

// Every table column of a peso amount filters by the money range (Mínimo and
// Máximo stacked, each with its `$`), so a `number` column named like a price,
// cost, sale, expense or balance must declare `format: 'money'`.
const SOURCES = import.meta.glob(['/src/features/**/*.tsx', '/src/components/**/*.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const MONEY_LABEL =
  /^(precio|costo|valor|total|monto|saldo|pago acordado|ingreso|gasto|utilidad|por pagar|por cobrar)/i

function columnBlocks(src: string): string[] {
  const out: string[] = []
  const re = /\bcol(?:<[^>]*>)?\(\{/g
  for (let m = re.exec(src); m; m = re.exec(src)) {
    let i = m.index + m[0].length
    let depth = 1
    while (depth && i < src.length) {
      if (src[i] === '{') depth++
      else if (src[i] === '}') depth--
      i++
    }
    out.push(src.slice(m.index, i))
  }
  return out
}

describe('money columns', () => {
  it('filter every peso amount by the money range', () => {
    const offenders: string[] = []
    for (const [file, src] of Object.entries(SOURCES)) {
      for (const blk of columnBlocks(src)) {
        const label = /label: '([^']+)'/.exec(blk)?.[1]
        if (!label || !MONEY_LABEL.test(label)) continue
        if (!/filter: 'number'/.test(blk) || !/format: 'money'/.test(blk))
          offenders.push(`${file}: ${label}`)
      }
    }
    expect(offenders).toEqual([])
  })
})

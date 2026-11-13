import { describe, it, expect } from 'vitest'

// The em-dash (U+2014) never appears in the app: not in the UI copy, not as an
// empty-cell placeholder (use "-"), not in comments. Use a comma, colon, period
// or parentheses.
const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx,css}', '!/src/test/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

// Being rewritten in another session at the time of this rule; drop each entry
// once that work lands without the dash.
const PENDING = new Set([
  '/src/components/shared/ProfileModal.tsx',
  '/src/features/usuarios/usuarios-page.tsx',
])

describe('no em-dash', () => {
  it('is in no source file', () => {
    const offenders = Object.entries(SOURCES)
      .filter(([file, src]) => !PENDING.has(file) && src.includes('—'))
      .map(([file]) => file)
    expect(offenders).toEqual([])
  })
})

import { describe, it, expect } from 'vitest'

// The em-dash (U+2014) never appears in the app: not in the UI copy, not as an
// empty-cell placeholder (use "-"), not in comments. Use a comma, colon, period
// or parentheses.
const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx,css}', '!/src/test/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

describe('no em-dash', () => {
  it('is in no source file', () => {
    const offenders = Object.entries(SOURCES)
      .filter(([, src]) => src.includes('\u2014'))
      .map(([file]) => file)
    expect(offenders).toEqual([])
  })
})

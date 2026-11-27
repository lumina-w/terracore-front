import { cn } from '@/lib/utils'

/** Text up to this length with at most one space stays on one line. */
const ONE_LINE_MAX = 14

/**
 * Splits `text` into at most two lines at the space that leaves the longest line
 * shortest. A table shrinks its columns to fit the screen, and a column squeezed
 * to its narrowest word wraps a name or a title into three or more lines; each
 * line rendered `nowrap` makes two lines the most it can take, and the column is
 * as wide as the longer of the two.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function splitTwoLines(raw: string): [string] | [string, string] {
  const text = raw.trim().replace(/\s+/g, ' ')
  const spaces = text.split(' ').length - 1
  if (spaces === 0 || (spaces === 1 && text.length <= ONE_LINE_MAX) || text.length <= ONE_LINE_MAX)
    return [text]
  let best = -1
  let bestLen = Infinity
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== ' ') continue
    const longest = Math.max(i, text.length - i - 1)
    if (longest < bestLen) {
      bestLen = longest
      best = i
    }
  }
  return [text.slice(0, best), text.slice(best + 1)]
}

/**
 * `text` in one or two lines (see `splitTwoLines`). Both lines are text of one
 * `nowrap` element, so neither wraps again, and the space before the break keeps
 * the words apart for search, tests and screen readers while the break hides it.
 */
export function TwoLines({ text, className }: { text: string; className?: string }) {
  const [first, second] = splitTwoLines(text)
  return (
    <span className={cn('whitespace-nowrap', className)}>
      {first}
      {second !== undefined && (
        <>
          {' '}
          <br />
          {second}
        </>
      )}
    </span>
  )
}

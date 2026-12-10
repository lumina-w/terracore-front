/**
 * `useLiveQuery` for tests that run on `fakeDexie`: runs the querier on mount
 * and again whenever a fake table changes, like Dexie's own live query does.
 *
 *   vi.mock('dexie-react-hooks', async () => (await import('@/test/liveQuery')).liveQueryModule())
 */
import { onFakeDbChange } from '@/test/fakeDexie'

export async function liveQueryModule() {
  const React = await import('react')
  return {
    useLiveQuery: (querier: () => unknown, _deps?: unknown[], initial?: unknown) => {
      const [value, setValue] = React.useState<unknown>(initial)
      const ref = React.useRef(querier)
      ref.current = querier
      React.useEffect(() => {
        let alive = true
        const run = () => {
          Promise.resolve(ref.current())
            .then((v) => {
              if (alive) setValue(v)
            })
            .catch(() => {})
        }
        run()
        const off = onFakeDbChange(run)
        return () => {
          alive = false
          off()
        }
      }, [])
      return value
    },
  }
}

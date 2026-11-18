import { useMemo, useState } from 'react'
import type { PaginationProps } from '@/components/shared/Pagination'

/**
 * The paging state of a list, the one every module uses with `Pagination`: give it
 * the rows already searched, filtered and sorted, and spread `props` on the
 * `Pagination`. The page goes back to 1 when any value of `resetOn` changes (the
 * search, a chip, a filter) and never points past the last page.
 */
export function usePagination<T>(rows: T[], resetOn: readonly unknown[] = []) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const resetKey = JSON.stringify(resetOn)
  const [lastKey, setLastKey] = useState(resetKey)
  if (lastKey !== resetKey) {
    setLastKey(resetKey)
    setPage(1)
  }
  const lastPage = Math.max(1, Math.ceil(rows.length / pageSize))
  const current = Math.min(page, lastPage)
  const shown = useMemo(
    () => rows.slice((current - 1) * pageSize, current * pageSize),
    [rows, current, pageSize],
  )
  return {
    rows: shown,
    page: current,
    pageSize,
    setPage,
    props: {
      total: rows.length,
      pageSize,
      page: current,
      onPage: setPage,
      onPageSize: (s: number) => {
        setPageSize(s)
        setPage(1)
      },
    } satisfies PaginationProps,
  }
}

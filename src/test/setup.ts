import '@testing-library/jest-dom/vitest'
import { configure } from '@testing-library/react'
import { afterEach } from 'vitest'
import { clearToasts } from '@/lib/toast'

// findBy and waitFor give up after one second by default. In the full parallel run
// (pre-push hook, CI) a page that mounts the whole app or parses a workbook can take
// longer, and those tests failed at random. A test that passes still returns at once.
configure({ asyncUtilTimeout: 5_000 })

// The Toaster lives on its own root in document.body, outside each test's
// render, so a toast from one test must not leak into the next.
afterEach(() => clearToasts())

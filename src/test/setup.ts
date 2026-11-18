import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { clearToasts } from '@/lib/toast'

// The Toaster lives on its own root in document.body, outside each test's
// render, so a toast from one test must not leak into the next.
afterEach(() => clearToasts())

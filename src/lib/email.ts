/**
 * The form an email travels in: trimmed and lowercase. The backend stores and
 * looks up addresses in lowercase, so a capital typed on a phone keyboard must
 * not make an account unreachable. Every auth request sends its email through
 * here, so signup, confirmation, login and recovery agree.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

/** Shape check only (something@domain.tld); the backend decides if the address is free. */
export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
}

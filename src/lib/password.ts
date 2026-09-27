/**
 * The password rule the backend enforces on register, change-password and
 * reset-password (`accounts.services.password_policy_errors` in
 * terracore-back): at least 10 characters, one uppercase, one lowercase and
 * one character that is neither a letter nor a digit. Every form that asks for
 * a new password reads it from here, so the checklist on screen and the
 * backend never disagree. If the backend rule changes, change this list too.
 */

export const PASSWORD_MIN_LENGTH = 10

export interface PasswordRule {
  key: 'length' | 'upper' | 'lower' | 'symbol'
  label: string
  test: (password: string) => boolean
}

export const PASSWORD_RULES: readonly PasswordRule[] = [
  {
    key: 'length',
    label: `${PASSWORD_MIN_LENGTH} caracteres o más`,
    test: (pw) => pw.length >= PASSWORD_MIN_LENGTH,
  },
  { key: 'upper', label: 'Una mayúscula', test: (pw) => /[A-Z]/.test(pw) },
  { key: 'lower', label: 'Una minúscula', test: (pw) => /[a-z]/.test(pw) },
  { key: 'symbol', label: 'Un símbolo', test: (pw) => /[^A-Za-z0-9]/.test(pw) },
]

/** Each rule with whether `password` meets it, in display order. */
export function passwordChecks(password: string): { rule: PasswordRule; ok: boolean }[] {
  return PASSWORD_RULES.map((rule) => ({ rule, ok: rule.test(password) }))
}

export function isStrongPassword(password: string): boolean {
  return PASSWORD_RULES.every((rule) => rule.test(password))
}

export const PASSWORD_PLACEHOLDER = `Mínimo ${PASSWORD_MIN_LENGTH} caracteres`

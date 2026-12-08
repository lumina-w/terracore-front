import '@/features/auth/login-backdrop.css'

/** TerraCore green behind the auth form, with orange glows drifting slowly. */
export function LoginBackdrop() {
  return (
    <div
      aria-hidden="true"
      data-tc-static
      className="tc-login-backdrop pointer-events-none absolute inset-0 overflow-hidden"
    >
      <div className="tc-login-blob tc-login-blob-a" />
      <div className="tc-login-blob tc-login-blob-b" />
      <div className="tc-login-blob tc-login-blob-c" />
    </div>
  )
}

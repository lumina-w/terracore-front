import { Check, X } from 'lucide-react'

export type FieldRuleItem = { ok: boolean; label: string }

/** One check under a field (a password rule, a length): green check when met, muted cross otherwise. */
export function FieldRule({ ok, label }: FieldRuleItem) {
  return (
    <div className="flex items-center gap-1.5 text-xs">
      {ok ? (
        <Check size={12} className="shrink-0 text-success" />
      ) : (
        <X size={12} className="shrink-0 text-muted-foreground" />
      )}
      <span className={ok ? 'text-success-foreground' : 'text-muted-foreground'}>{label}</span>
    </div>
  )
}

/** A list of `FieldRule`s, such as the password checklist. */
export function FieldRules({ rules }: { rules: FieldRuleItem[] }) {
  if (rules.length === 0) return null
  return (
    <div className="flex flex-col gap-1">
      {rules.map((r) => (
        <FieldRule key={r.label} {...r} />
      ))}
    </div>
  )
}

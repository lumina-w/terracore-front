import type { ReactNode } from 'react'

/** A rule with several items: an optional lead line, then one bullet per item. */
export function RuleList({ lead, items }: { lead?: ReactNode; items: ReactNode[] }) {
  return (
    <span className="block text-xs leading-snug">
      {lead && <span className="block">{lead}</span>}
      <ul className="m-0 mt-0.5 list-disc pl-4">
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </span>
  )
}

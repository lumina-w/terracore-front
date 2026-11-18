import React from 'react'
import { useKpiTint } from '@/components/molecules/kpi-card'
import { cn } from '@/lib/utils'

export type InfoCardLabeledItem = {
  key?: React.Key
  label?: React.ReactNode
  content: React.ReactNode
}

export type InfoCardItem = InfoCardLabeledItem | React.ReactNode

function isLabeledItem(item: InfoCardItem): item is InfoCardLabeledItem {
  return (
    typeof item === 'object' && item !== null && !React.isValidElement(item) && 'content' in item
  )
}

/** Bulleted list styled for `InfoCard`. */
export function InfoCardList({ items, className }: { items: InfoCardItem[]; className?: string }) {
  const onTint = useKpiTint()
  if (items.length === 0) return null
  return (
    <ul className={cn('m-0 flex list-disc flex-col gap-1 pl-4', className)}>
      {items.map((item, index) => {
        if (isLabeledItem(item)) {
          return (
            <li key={item.key ?? index}>
              {item.label !== undefined && (
                <span
                  className={cn(
                    'font-semibold',
                    onTint ? 'text-foreground' : 'text-info-foreground',
                  )}
                >
                  {item.label}:{' '}
                </span>
              )}
              {item.content}
            </li>
          )
        }
        return <li key={index}>{item}</li>
      })}
    </ul>
  )
}

/** One titled/leaded section inside an `InfoCard`, with an optional bulleted list. */
export function InfoCardSection({
  title,
  lead,
  items,
  children,
  className,
}: {
  title?: React.ReactNode
  lead?: React.ReactNode
  items?: InfoCardItem[]
  children?: React.ReactNode
  className?: string
}) {
  const onTint = useKpiTint()
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      {title && (
        <p className={cn('m-0 font-semibold', onTint ? 'text-foreground' : 'text-info-foreground')}>
          {title}
        </p>
      )}
      {lead && <p className="m-0">{lead}</p>}
      {items && items.length > 0 && <InfoCardList items={items} />}
      {children}
    </div>
  )
}

const sizeClass = {
  sm: 'px-3.5 py-3 text-xs leading-relaxed',
  md: 'px-4 py-3 text-sm leading-relaxed',
} as const

/**
 * Blue explanatory card (`info` tone) with built-in support for a title, lead text,
 * and bulleted lists.
 */
export function InfoCard({
  title,
  lead,
  items,
  children,
  size = 'sm',
  className,
}: {
  title?: React.ReactNode
  lead?: React.ReactNode
  items?: InfoCardItem[]
  children?: React.ReactNode
  size?: keyof typeof sizeClass
  className?: string
}) {
  const onTint = useKpiTint()
  const hasHeaderContent = Boolean(title || lead || (items && items.length > 0))
  return (
    <div
      className={cn(
        'flex flex-col gap-3 rounded-lg border',
        onTint
          ? 'border-border bg-white text-foreground'
          : 'border-info-300 bg-info-100 text-info-foreground',
        sizeClass[size],
        className,
      )}
    >
      {hasHeaderContent && <InfoCardSection title={title} lead={lead} items={items} />}
      {children}
    </div>
  )
}

import React from 'react'
import { ModalLayer } from '@/components/molecules/modal-layer'
import { cn } from '@/lib/utils'

const iconTone = {
  danger: 'bg-destructive-100 text-destructive-900',
  brand: 'bg-primary-50 text-primary',
  neutral: 'bg-muted text-muted-foreground',
}

/**
 * The full screen that stands in for the app when it cannot go on: the 404, the error
 * screen and the inactive account. An icon tile (or a big code such as "404"), the
 * title, the text and one row of actions, sign out first and the main action last.
 * `blocking` lays it over everything as an alert dialog, for a state nothing behind it
 * can recover from.
 */
export function StatusScreen({
  icon,
  code,
  tone = 'danger',
  title,
  description,
  children,
  actions,
  blocking,
  contained,
  titleId,
  descriptionId,
}: {
  icon?: React.ReactNode
  /** A big faded code over the title ("404"), instead of the icon. */
  code?: string
  tone?: keyof typeof iconTone
  title: React.ReactNode
  description?: React.ReactNode
  /** More lines under the description (a detail, a support link, an alert). */
  children?: React.ReactNode
  actions?: React.ReactNode
  blocking?: boolean
  /** Inside the app layout (a module that failed to load): fills the content area, not the window. */
  contained?: boolean
  titleId?: string
  descriptionId?: string
}) {
  const body = (
    <div className="flex w-full max-w-md flex-col items-center gap-3 text-center">
      {code ? (
        <p className="mb-3 select-none text-8xl font-bold leading-none text-muted-foreground/20">
          {code}
        </p>
      ) : (
        icon && (
          <span
            className={cn(
              'mb-1 flex size-14 items-center justify-center rounded-2xl',
              iconTone[tone],
            )}
          >
            {icon}
          </span>
        )
      )}
      <h1 id={titleId} className="m-0 text-2xl font-bold text-foreground">
        {title}
      </h1>
      {description && (
        <p id={descriptionId} className="m-0 text-md text-pretty text-muted-foreground">
          {description}
        </p>
      )}
      {children && (
        <div className="flex flex-col gap-2 text-sm text-muted-foreground">{children}</div>
      )}
      {actions && (
        <div className="mt-3 flex w-full flex-col-reverse gap-2.5 max-md:*:w-full md:flex-row md:flex-wrap md:justify-center">
          {actions}
        </div>
      )}
    </div>
  )

  if (blocking) {
    return (
      <ModalLayer
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="z-[400] overflow-y-auto bg-background/95 px-6 py-12 backdrop-blur-sm"
      >
        {body}
      </ModalLayer>
    )
  }
  return (
    <div
      className={cn(
        'flex items-center justify-center bg-background px-6',
        // The app-layout content wrapper is only as tall as its children. A percentage
        // height here therefore cannot centre a failed module vertically. Use the
        // viewport minus the persistent header instead, so every contained status
        // screen shares the same centred placement.
        contained
          ? 'min-h-[calc(100dvh-3.5rem)] py-16 md:min-h-[calc(100dvh-4rem)]'
          : 'min-h-screen',
      )}
    >
      {body}
    </div>
  )
}

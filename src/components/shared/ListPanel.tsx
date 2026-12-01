import React from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '@/components/ui/icon'
import { IconButton } from '@/components/ui/icon-button'
import { useEscapeToClose } from '@/hooks/useEscapeToClose'
import { useListFullscreen, useListFullscreenHost } from '@/hooks/useListFullscreen'
import { cn } from '@/lib/utils'

/**
 * The card of every module list (Animales, Cultivos, Insumos, Herramientas,
 * Producción, Salud animal): from `lg` a white bordered card. Modules only pass
 * their pieces; the layout and the behaviour live here, never in a page:
 *
 * - `actions`: optional right-corner tab ear protruding above the top-right corner
 *   of the card for the module's primary actions (`ModuleActions`).
 * - `toolbar`: the search and filter bar, a `ListPanelHeader` (it brings the full
 *   screen toggle).
 * - `children`: the content, the table, the mobile cards or the `EmptyState`.
 * - `footer`: the `Pagination`, once for every width (framed as a card below `lg`).
 *   Content that owns its pagination (a tab component with its own page state, like
 *   Movimientos in Insumos) renders it with `ListPanelFooter` instead, into the same box.
 *
 * On full screen (`useListFullscreen`) the panel fills the window under the page
 * header: the toolbar and the footer stay put and only the content scrolls, both
 * ways, with the sticky table header on top. Below `lg` it is a plain column.
 */
export function ListPanel({
  actions,
  toolbar,
  footer,
  children,
}: {
  actions?: React.ReactNode
  toolbar?: React.ReactNode
  footer?: React.ReactNode
  children: React.ReactNode
}) {
  useListFullscreenHost()
  const [tabsBox, setTabsBox] = React.useState<HTMLDivElement | null>(null)
  const [footerBox, setFooterBox] = React.useState<HTMLDivElement | null>(null)
  return (
    <TabsBox.Provider value={tabsBox}>
      <section data-fs-keep="panel" className="flex flex-col">
        {/* Left-corner tabs and right-corner actions sit in snug ears protruding above the table card. */}
        <div
          ref={setTabsBox}
          data-list-tabs
          className="empty:hidden max-lg:mb-3 max-lg:flex max-lg:flex-col max-lg:gap-3 lg:grid lg:grid-cols-[auto_1fr_auto] lg:items-end lg:gap-3 lg:relative lg:z-10 lg:-mb-px"
        >
          {actions && (
            <div
              data-list-actions-ear
              className="max-lg:order-first w-full lg:relative lg:row-start-1 lg:col-start-3 lg:justify-self-end lg:w-fit lg:bg-white lg:border lg:border-b-0 lg:border-border lg:rounded-t-xl lg:px-3 lg:pt-2.5 lg:pb-2"
            >
              {actions}
            </div>
          )}
        </div>
        <div
          data-list-panel
          className={cn(
            'flex flex-col gap-3 lg:gap-0 lg:bg-white lg:border lg:border-border lg:rounded-xl lg:overflow-hidden',
            actions && 'lg:rounded-tr-none',
          )}
        >
          {toolbar}
          <div data-list-body className="flex flex-col gap-3 lg:gap-0">
            <FooterBox.Provider value={footerBox}>{children}</FooterBox.Provider>
          </div>
          {/* Always mounted, so `ListPanelFooter` has somewhere to render; hidden while empty. */}
          <div
            ref={setFooterBox}
            data-list-footer
            className="empty:hidden max-lg:rounded-xl max-lg:border max-lg:border-border max-lg:overflow-hidden"
          >
            {footer}
          </div>
        </div>
      </section>
    </TabsBox.Provider>
  )
}

const TabsBox = React.createContext<HTMLDivElement | null>(null)
const FooterBox = React.createContext<HTMLDivElement | null>(null)

/** Renders its children (a `Pagination`) in the footer of the enclosing `ListPanel`. */
export function ListPanelFooter({ children }: { children: React.ReactNode }) {
  const box = React.useContext(FooterBox)
  return box ? createPortal(children, box) : null
}

/**
 * The search and filter bar on top of a `ListPanel`. By default its groups are
 * pushed to both ends; `centered` places the tabs centered in an independent top row
 * above the search/actions and filter chips row. From `lg` the full screen toggle
 * closes the bar on the right, next to the last group (the chips), on every list:
 * modules never add it themselves.
 */
export function ListPanelHeader({
  centered = false,
  children,
}: {
  centered?: boolean
  children: React.ReactNode
}) {
  const tabsBox = React.useContext(TabsBox)
  const groups = React.Children.toArray(children)
  if (centered && groups.length >= 2) {
    const [left, tabs, ...rest] = groups
    const last = rest.pop()
    const tabEar = (
      <div
        data-list-tab-ear
        className="w-full lg:relative lg:row-start-1 lg:col-start-1 lg:justify-self-start lg:w-fit lg:bg-white lg:border lg:border-b-0 lg:border-border lg:rounded-t-xl lg:px-3 lg:pt-2.5 lg:pb-2"
      >
        {tabs}
      </div>
    )
    return (
      <>
        {tabsBox ? createPortal(tabEar, tabsBox) : null}
        <div className="flex flex-col gap-3 lg:p-4 lg:border-b lg:border-border">
          {!tabsBox && <div className="flex justify-center">{tabEar}</div>}
          <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
            {left}
            {rest}
            <div className="max-lg:contents lg:flex lg:items-center lg:justify-end lg:ml-auto lg:gap-2">
              {last}
              <ListFullscreenButton />
            </div>
          </div>
        </div>
      </>
    )
  }
  const last = groups.length > 1 ? groups.pop() : null
  return (
    <div
      className={cn(
        'flex flex-col gap-3 lg:p-4 lg:border-b lg:border-border',
        'lg:flex-row lg:flex-wrap lg:items-center lg:justify-between',
      )}
    >
      {groups}
      {/* Below `lg` the wrapper vanishes (`contents`) and the last group flows as before. */}
      <div className="max-lg:contents lg:flex lg:items-center lg:justify-end lg:ml-auto lg:gap-2">
        {last}
        <ListFullscreenButton />
      </div>
    </div>
  )
}

/** Puts the list on full screen and back (`useListFullscreen`); Escape also leaves it. */
function ListFullscreenButton() {
  const { isFullscreen, toggle, exit } = useListFullscreen()
  useEscapeToClose(exit, isFullscreen)
  const label = isFullscreen ? 'Salir de pantalla completa' : 'Ver la tabla en pantalla completa'
  return (
    <IconButton
      variant="outline"
      size="sm"
      aria-label={label}
      aria-pressed={isFullscreen}
      title={label}
      className="max-lg:hidden shrink-0"
      onClick={toggle}
    >
      <Icon name={isFullscreen ? 'minimize-2' : 'maximize-2'} size={16} />
    </IconButton>
  )
}

/**
 * The title group of a `ListPanelHeader` for a list that sits inside a page with
 * its own header (the tabs of Finanzas): the list's name and a one-line summary.
 */
export function ListPanelTitle({ title, subtitle }: { title: string; subtitle?: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <h3 className="m-0 text-base font-semibold">{title}</h3>
      {subtitle && <span className="text-xs text-muted-foreground">{subtitle}</span>}
    </div>
  )
}

/** The create button a tab puts in the module header. */
export interface TabCreateAction {
  label: string
  icon: string
  /** Left out without permission: the tab keeps its other header actions. */
  onCreate?: () => void
  disabled?: boolean
}

/**
 * The header actions of a module with tabs, for `ModuleActions`: only the tabs in
 * `actions` show them, each with its own create button. On any other tab they
 * fold away; between two tabs with actions the create button swaps its label.
 */
export function useTabActions<K extends string>(
  activeTab: K,
  actions: Partial<Record<K, TabCreateAction>>,
) {
  const action = actions[activeTab]
  return {
    actionsVisible: action !== undefined,
    createLabel: action?.label,
    createIcon: action?.icon,
    onCreate: action?.onCreate,
    createDisabled: action?.disabled,
  }
}

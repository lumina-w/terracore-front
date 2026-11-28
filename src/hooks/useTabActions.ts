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
 * `actions` enable the create/import actions, each with its own create button. On
 * any other tab the buttons stay visible and disabled (with a tooltip) instead of
 * disappearing; between two tabs with actions the create button swaps its label.
 */
export function useTabActions<K extends string>(
  activeTab: K,
  actions: Partial<Record<K, TabCreateAction>>,
) {
  const action = actions[activeTab]
  const fallback = action ?? Object.values<TabCreateAction | undefined>(actions).find(Boolean)
  return {
    actionsVisible: action !== undefined,
    createLabel: fallback?.label,
    createIcon: fallback?.icon,
    onCreate: fallback?.onCreate,
    createDisabled: action ? action.disabled : fallback !== undefined,
  }
}

import {
  ContextMenuContentSurface,
  type ContextMenuSurfaceProps,
} from "./context-menu-content.shared";

export type ContextMenuSubmenuContentProps = ContextMenuSurfaceProps;

/**
 * The floating surface for a submenu — the same elevated, scrollable panel as `ContextMenuContent`,
 * anchored beside its parent row instead of at the pointer. Place it inside a `ContextMenuSubmenu`,
 * alongside the `ContextMenuSubmenuTrigger` that opens it. Leaves `sizing` unset by default, so a
 * submenu hugs its content instead of inheriting the root's dropdown-style width floor and height
 * cap.
 */
export function ContextMenuSubmenuContent(props: ContextMenuSubmenuContentProps) {
  return <ContextMenuContentSurface {...props} />;
}

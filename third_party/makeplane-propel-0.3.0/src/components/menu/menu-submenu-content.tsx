import { MenuContentSurface, type MenuSurfaceProps } from "./menu-content.shared";

export type MenuSubmenuContentProps = Omit<MenuSurfaceProps, "side"> & {
  /** Which side of the parent row the submenu opens toward. @default "right" */
  side?: MenuSurfaceProps["side"];
};

/**
 * The floating surface for a submenu — the same elevated, scrollable panel as `MenuContent`, but
 * anchored beside its parent row instead of below a trigger. Place it inside a `MenuSubmenu`,
 * alongside the `MenuSubmenuTrigger` that opens it.
 */
export function MenuSubmenuContent({
  side = "right",
  sideOffset = 4,
  align = "start",
  ...props
}: MenuSubmenuContentProps) {
  return <MenuContentSurface side={side} sideOffset={sideOffset} align={align} {...props} />;
}

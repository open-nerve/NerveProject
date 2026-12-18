import { ContextMenu as BaseContextMenu } from "@base-ui/react/context-menu";

import { ContextMenuPopup } from "../../elements/context-menu/context-menu-popup";
import { OverlayPanel, type OverlayPanelSizing } from "../../internal/overlay-panel";
import { Positioner } from "../../internal/positioner";

export type ContextMenuContentSizing = OverlayPanelSizing;

/**
 * The props both context-menu surfaces share. `sizing` carries no `@default` here because the root
 * and a submenu pick different ones — `ContextMenuContent` sizes itself `menu`,
 * `ContextMenuSubmenuContent` leaves it unset — so each declares its own; otherwise the generated
 * props table would advertise one surface's default on both. `render` is omitted because this
 * surface always grafts the styled `ContextMenuPopup` at `elevation="flat"` inside an
 * `OverlayPanel`, so a consumer-passed `render` would be overwritten and silently do nothing.
 */
export type ContextMenuSurfaceProps = Omit<
  BaseContextMenu.Popup.Props,
  "className" | "style" | "render"
> & {
  /**
   * Which side of the anchor the popup opens toward. Leave it unset at the root: an explicit `side`
   * opts out of Base UI's pointer-hugging offsets, so the menu detaches from the cursor. A submenu
   * opens toward `inline-end` unless told otherwise.
   */
  side?: BaseContextMenu.Positioner.Props["side"];
  /** Distance in px between the anchor and the popup. */
  sideOffset?: BaseContextMenu.Positioner.Props["sideOffset"];
  /** Alignment of the popup relative to the anchor along `side`. */
  align?: BaseContextMenu.Positioner.Props["align"];
  /**
   * Additional offset in px along the align axis — slides the popup along the anchor's edge without
   * changing `align`.
   *
   * @default 0
   */
  alignOffset?: BaseContextMenu.Positioner.Props["alignOffset"];
  /**
   * Minimum gap in px between the popup and the viewport edge it would otherwise touch.
   *
   * @default 5
   */
  collisionPadding?: BaseContextMenu.Positioner.Props["collisionPadding"];
  /**
   * The element or rect the popup is confined to when avoiding collisions. Base UI's clipping
   * ancestors when unset.
   */
  collisionBoundary?: BaseContextMenu.Positioner.Props["collisionBoundary"];
  /**
   * What to do when the popup would overflow the boundary, set per axis: flip to the other side,
   * shift along it, or stay put. Base UI flips the side and shifts the alignment when unset.
   */
  collisionAvoidance?: BaseContextMenu.Positioner.Props["collisionAvoidance"];
  /**
   * Keep the popup on screen after its anchor scrolls out of view, instead of following it out.
   *
   * @default false
   */
  sticky?: BaseContextMenu.Positioner.Props["sticky"];
  /**
   * Which CSS `position` the positioner uses. `fixed` escapes overflow-clipping ancestors.
   *
   * @default "absolute"
   */
  positionMethod?: BaseContextMenu.Positioner.Props["positionMethod"];
  /**
   * Position against this element instead of the pointer — an element, a ref, a virtual element, or
   * a function returning one. Geometry only; right-click targeting is unchanged.
   */
  anchor?: BaseContextMenu.Positioner.Props["anchor"];
  /**
   * Stop tracking layout shifts of the anchor — position once, on open.
   *
   * @default false
   */
  disableAnchorTracking?: BaseContextMenu.Positioner.Props["disableAnchorTracking"];
  /**
   * How the menu popup is sized — width for every value, plus a height cap for `menu`. `menu` is
   * the dropdown's own 192–320px width range with a 384px height cap, `anchor` matches the
   * trigger's width, `auto` hugs the content with a small floor, and `sm`/`md`/`lg` are the fixed
   * picker widths (256/288/384px). Omit it to hug the content with no floor at all.
   */
  sizing?: ContextMenuContentSizing;
};

export function ContextMenuContentSurface({
  side,
  sideOffset,
  align,
  alignOffset,
  collisionPadding,
  collisionBoundary,
  collisionAvoidance,
  sticky,
  positionMethod,
  anchor,
  disableAnchorTracking,
  sizing,
  ...props
}: ContextMenuSurfaceProps) {
  return (
    <BaseContextMenu.Portal>
      <BaseContextMenu.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignOffset={alignOffset}
        collisionPadding={collisionPadding}
        collisionBoundary={collisionBoundary}
        collisionAvoidance={collisionAvoidance}
        sticky={sticky}
        positionMethod={positionMethod}
        anchor={anchor}
        disableAnchorTracking={disableAnchorTracking}
        render={<Positioner />}
      >
        <OverlayPanel elevation="overlay" radius="lg" sizing={sizing}>
          <BaseContextMenu.Popup {...props} render={<ContextMenuPopup elevation="flat" />} />
        </OverlayPanel>
      </BaseContextMenu.Positioner>
    </BaseContextMenu.Portal>
  );
}

import { Select as BaseSelect } from "@base-ui/react/select";

import { ListboxPopup, type ListboxPopupProps } from "../../internal/listbox-popup";
import { Positioner } from "../../internal/positioner";

export type SelectContentProps = ListboxPopupProps & {
  /** Which side of the trigger the list opens toward. @default "bottom" */
  side?: BaseSelect.Positioner.Props["side"];
  /** Distance in px between the trigger and the list. @default 4 */
  sideOffset?: BaseSelect.Positioner.Props["sideOffset"];
  /** Alignment of the list relative to the trigger along `side`. @default "start" */
  align?: BaseSelect.Positioner.Props["align"];
  /**
   * Additional offset in px along the align axis — slides the list along the trigger's edge without
   * changing `align`.
   *
   * @default 0
   */
  alignOffset?: BaseSelect.Positioner.Props["alignOffset"];
  /**
   * Minimum gap in px between the list and the viewport edge it would otherwise touch.
   *
   * @default 5
   */
  collisionPadding?: BaseSelect.Positioner.Props["collisionPadding"];
  /**
   * The element or rect the list is confined to when avoiding collisions. Base UI's clipping
   * ancestors when unset.
   */
  collisionBoundary?: BaseSelect.Positioner.Props["collisionBoundary"];
  /**
   * What to do when the list would overflow the boundary, set per axis: flip to the other side,
   * shift along it, or stay put. Base UI flips the side and shifts the alignment when unset.
   */
  collisionAvoidance?: BaseSelect.Positioner.Props["collisionAvoidance"];
  /**
   * Keep the list on screen after the trigger scrolls out of view, instead of following it out.
   *
   * @default false
   */
  sticky?: BaseSelect.Positioner.Props["sticky"];
  /**
   * Which CSS `position` the positioner uses. `fixed` escapes overflow-clipping ancestors, e.g. a
   * trigger inside a sticky header.
   *
   * @default "absolute"
   */
  positionMethod?: BaseSelect.Positioner.Props["positionMethod"];
  /**
   * Position against this element instead of the trigger — an element, a ref, a virtual element, or
   * a function returning one. Geometry only; the trigger keeps its role and interactions.
   */
  anchor?: BaseSelect.Positioner.Props["anchor"];
  /**
   * Stop tracking layout shifts of the anchor — position once, on open.
   *
   * @default false
   */
  disableAnchorTracking?: BaseSelect.Positioner.Props["disableAnchorTracking"];
  /**
   * Overlap the popup onto the trigger so the selected item's text lines up with the trigger's
   * value (native `<select>`-style). Figma's spec opens the list flush below the trigger instead,
   * so this defaults off — enable per-instance for the native-alignment look.
   *
   * @default false
   */
  alignItemWithTrigger?: BaseSelect.Positioner.Props["alignItemWithTrigger"];
};

/** The select list surface: Base UI portal + positioner + popup grafted onto Propel styling. */
export function SelectContent({
  side = "bottom",
  sideOffset = 4,
  align = "start",
  alignOffset,
  collisionPadding,
  collisionBoundary,
  collisionAvoidance,
  sticky,
  positionMethod,
  anchor,
  disableAnchorTracking,
  alignItemWithTrigger = false,
  ...props
}: SelectContentProps) {
  return (
    <BaseSelect.Portal>
      <BaseSelect.Positioner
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
        alignItemWithTrigger={alignItemWithTrigger}
        render={<Positioner />}
      >
        <BaseSelect.Popup {...props} render={<ListboxPopup />} />
      </BaseSelect.Positioner>
    </BaseSelect.Portal>
  );
}

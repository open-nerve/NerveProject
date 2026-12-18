import { Combobox as BaseCombobox } from "@base-ui/react/combobox";
import type * as React from "react";

import { ComboboxPopup } from "../../elements/combobox";
import { OverlayPanel, type OverlayPanelSizing } from "../../internal/overlay-panel";
import { Positioner } from "../../internal/positioner";

export type ComboboxContentSizing = OverlayPanelSizing;

export type ComboboxContentProps = Omit<
  BaseCombobox.Popup.Props,
  "className" | "style" | "render"
> & {
  /** Which side of the input the list opens toward. @default "bottom" */
  side?: BaseCombobox.Positioner.Props["side"];
  /** Distance in px between the input and the list. @default 4 */
  sideOffset?: BaseCombobox.Positioner.Props["sideOffset"];
  /** Alignment of the list relative to the input along `side`. @default "start" */
  align?: BaseCombobox.Positioner.Props["align"];
  /**
   * Additional offset in px along the align axis — slides the list along the input's edge without
   * changing `align`.
   *
   * @default 0
   */
  alignOffset?: BaseCombobox.Positioner.Props["alignOffset"];
  /**
   * Minimum gap in px between the list and the viewport edge it would otherwise touch.
   *
   * @default 5
   */
  collisionPadding?: BaseCombobox.Positioner.Props["collisionPadding"];
  /**
   * The element or rect the list is confined to when avoiding collisions. Base UI's clipping
   * ancestors when unset.
   */
  collisionBoundary?: BaseCombobox.Positioner.Props["collisionBoundary"];
  /**
   * What to do when the list would overflow the boundary, set per axis: flip to the other side,
   * shift along it, or stay put. Base UI flips the side and shifts the alignment when unset.
   */
  collisionAvoidance?: BaseCombobox.Positioner.Props["collisionAvoidance"];
  /**
   * Keep the list on screen after the input scrolls out of view, instead of following it out.
   *
   * @default false
   */
  sticky?: BaseCombobox.Positioner.Props["sticky"];
  /**
   * Which CSS `position` the positioner uses. `fixed` escapes overflow-clipping ancestors, e.g. an
   * input inside a sticky header.
   *
   * @default "absolute"
   */
  positionMethod?: BaseCombobox.Positioner.Props["positionMethod"];
  /**
   * Position against this element instead of the input — an element, a ref, a virtual element, or a
   * function returning one. Geometry only; the input keeps its role and interactions.
   */
  anchor?: BaseCombobox.Positioner.Props["anchor"];
  /**
   * Stop tracking layout shifts of the anchor — position once, on open.
   *
   * @default false
   */
  disableAnchorTracking?: BaseCombobox.Positioner.Props["disableAnchorTracking"];
  /**
   * How the popup is sized — width for every value, plus a height cap for `menu`. `anchor` matches
   * the input's width, `sm`/`md`/`lg` are the fixed picker widths (256/288/384px), `auto` hugs the
   * content with a small floor, and `menu` is the dropdown's own 192–320px width range with a 384px
   * height cap.
   *
   * @default "anchor"
   */
  sizing?: ComboboxContentSizing;
  /**
   * Sticky chrome pinned above the list, e.g. a `ComboboxSearch`. When the input lives in this
   * slot, the overlay is a `role="dialog"` and needs a name — pass `aria-labelledby` pointing at
   * the visible field label, or `aria-label`.
   */
  search?: React.ReactNode;
  /** Sticky chrome pinned below the list. */
  footer?: React.ReactNode;
};

/**
 * The combobox list surface: Base UI portal + positioner, with `Combobox.Popup` grafted onto the
 * same elevated `OverlayPanel` `MenuContent` uses. Search/footer therefore live _inside_ the dialog
 * (unlike Menu, where they must sit outside `role="menu"`). The inner `ComboboxPopup` is
 * padding-only; sticky chrome stays pinned outside the scroll area.
 *
 * When the input is in the panel (`ComboboxSearch` in `search`), the overlay is a dialog — name it
 * with `aria-labelledby` on the visible field label, or `aria-label`. Filter-in-field compositions
 * (`ComboboxInputGroup` / `ComboboxChips`) keep `role="presentation"` and need no dialog name.
 */
export function ComboboxContent({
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
  sizing = "anchor",
  search,
  footer,
  children,
  ...props
}: ComboboxContentProps) {
  return (
    <BaseCombobox.Portal>
      <BaseCombobox.Positioner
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
        <BaseCombobox.Popup
          {...props}
          render={
            <OverlayPanel
              elevation="overlay"
              radius="lg"
              sizing={sizing}
              header={search}
              footer={footer}
            />
          }
        >
          <ComboboxPopup elevation="flat">{children}</ComboboxPopup>
        </BaseCombobox.Popup>
      </BaseCombobox.Positioner>
    </BaseCombobox.Portal>
  );
}

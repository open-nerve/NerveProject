import { cva, cx } from "class-variance-authority";

import { itemIndicatorClass } from "./item-indicator";
import { popupSurfaceClass } from "./popup-surface";

/**
 * Shared menu-list furniture used by both the dropdown `Menu` and `ContextMenu` families (rule 4a).
 * Chrome that must stay byte-identical across the two lives here — the elevated list popup, the
 * interactive row base, the row look palette, the leading single-select check gutter, the radio-dot
 * indicator, and the separator — so a Figma tweak lands once. Family-only pieces (Menu's stacked
 * layout / accent / search / footer; ContextMenu's thinner variant set) stay in each family's
 * `variants.ts` and compose these.
 */

/**
 * Raised/flat list popup, shared by `Menu` and `ContextMenu`'s own `popupVariants`.
 *
 * `flat` carries its own fade tied to `data-ending-style`: Base UI measures the transition duration
 * on this exact element (the one it renders via `render`) to decide how long to keep the popup
 * mounted while closing, not on the surrounding `OverlayPanel` card — an ancestor's transition
 * doesn't count. `OverlayPanel` reacts to the nested popup's `data-ending-style` via
 * `has-[[role=menu][data-ending-style]]` (and the Popover `role=dialog` equivalent) so the whole
 * card scales and fades out in step, without treating a Combobox item indicator's own ending-style
 * as the panel closing.
 */
export const menuListPopupVariants = cva("", {
  variants: {
    /**
     * Whether the popup draws its own surface. `raised` is the standalone surface — its own
     * elevation, radius, border and animated transform origin, used when the popup IS the family's
     * outer chrome (the elements-tier story). `flat` is the padded list that sits _inside_ an
     * `OverlayPanel` — the family's ready-made content (`MenuContent`, `ContextMenuContent`)
     * provides the elevated, scrollable shell, so the popup only contributes padding.
     */
    elevation: {
      raised: cx(popupSurfaceClass, "min-w-40 p-1"),
      flat: "p-1 transition-opacity duration-150 outline-none data-ending-style:opacity-0",
    },
  },
});

/**
 * Interactive row chrome shared by every menu-style item / link / checkbox / radio / submenu
 * trigger: full-width flex row, control-scale type, icon `--node-size`, disabled treatment.
 * `group/item` lets trailing carets react to the row's disabled state.
 */
export const menuRowBaseClass = cx(
  "group/item flex w-full gap-(--control-gap-md) rounded-md px-2 text-body-xs-regular outline-none select-none [--node-size:var(--control-glyph-md)]",
  "data-disabled:pointer-events-none data-disabled:text-disabled",
);

/** Pointer/keyboard highlight fill — background only, leaves the row's text colour alone. */
export const menuRowHighlightClass = "data-highlighted:bg-layer-transparent-hover";

/** Keep the highlight while a submenu stays open beside the trigger. */
export const menuRowPopupOpenHighlightClass = "data-popup-open:bg-layer-transparent-hover";

/**
 * Single-line 28px row height (propel's first control step), with no cursor styling of its own —
 * `MenuItem`'s standalone `layout.single` composes this bare, so the height ramp has one source of
 * truth without picking up `menuRowSingleClass`'s `cursor-default` (a MenuItem row has never had
 * it; that split is deliberate, not an oversight of this extraction).
 */
export const menuRowSingleHeightClass = "h-7 items-center";

/** Single-line 28px row, with the `cursor-default` every row but plain `MenuItem` carries. */
export const menuRowSingleClass = cx(menuRowSingleHeightClass, "cursor-default");

/**
 * Row look palette. `neutral` is the standard hierarchy, `accent` marks the primary action,
 * `danger` marks a destructive one. Highlight locks keep accent/danger text from flipping when the
 * fill changes.
 */
export const menuRowVariantClasses = {
  neutral: "text-primary",
  accent: "text-accent-primary data-disabled:text-disabled data-highlighted:text-accent-primary",
  danger: "text-danger-primary data-disabled:text-disabled data-highlighted:text-danger-primary",
} as const;

/**
 * Submenu-trigger look palette — same as `menuRowVariantClasses`, plus `data-popup-open` text locks
 * so accent/danger stay put while the nested menu is open.
 */
export const menuSubmenuRowVariantClasses = {
  neutral: "text-primary",
  accent:
    "text-accent-primary data-disabled:text-disabled data-highlighted:text-accent-primary data-popup-open:text-accent-primary",
  danger:
    "text-danger-primary data-disabled:text-disabled data-highlighted:text-danger-primary data-popup-open:text-danger-primary",
} as const;

/**
 * Leading single-select check gutter. `h-5 w-4` reserves the column so unselected rows stay
 * aligned; `not-data-selected:invisible` hides the glyph without collapsing it.
 */
export const menuItemIndicatorClass = cx(itemIndicatorClass, "h-5 w-4");

/**
 * Radio-row selection dot. Kept mounted for a stable gutter; the filled circle hides while Base UI
 * marks the indicator `data-unchecked`.
 */
export const menuRadioItemIndicatorClass = cx(
  "flex size-4 shrink-0 items-center justify-center text-icon-accent-primary",
  "data-unchecked:invisible [&>svg]:size-2 [&>svg]:fill-current",
);

/** Separator spanning the popup's horizontal padding. */
export const menuSeparatorClass = "-mx-1 my-1 border-t border-subtle";

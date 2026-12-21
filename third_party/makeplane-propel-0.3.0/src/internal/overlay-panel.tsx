import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cva, cx, type VariantProps } from "class-variance-authority";
import type * as React from "react";

import { ScrollArea } from "../components/scroll-area/index";
import { surfaceVariants, type SurfaceVariantProps } from "./surface";

// The shared scrollable-overlay shell. Menu surfaces, the context-menu panel, the
// breadcrumb overflow menu and the toolbar picker all render
// the same thing: an elevated surface capped at the positioner's available height,
// whose body scrolls inside a `ScrollArea` while optional sticky chrome (a search
// header, a footer) stays pinned outside the scroll. This bundles that composition
// so each call site only supplies its positioner + a Base UI popup, and never
// re-derives the surface / max-height / overflow / scroll classes (they had drifted
// across call sites). It pairs with `internal/surface` (the card tokens) the same way.
//
// This is a component, but an internal one: it lives outside `components/` and
// `hooks/` (the only folders the build turns into published subpaths), so it is not
// part of the package's public API.
//
// Two ways families use it:
// - Wrapper (Menu, ContextMenu): the Base UI popup is `children`, so
//   menuitems stay direct children of `role="menu"` and header/footer sit outside
//   that popup (ARIA-valid).
// - Graft target (Combobox): `Combobox.Popup` renders *this* element, so Search
//   lives inside `role="dialog"`. Clicking a row then does not leave the popup.
const overlayPanelVariants = cva(
  cx(
    // Cap at the height the positioner measured, and lay the sticky header / scroll
    // body / sticky footer out as a clipped column.
    "flex max-h-(--available-height) flex-col overflow-hidden outline-none",
    // Open/close animation. `--transform-origin` is set on the Base UI positioner and
    // inherits down to here. Wrapper families (Menu, ContextMenu) never get
    // `data-starting-style` on this card — Base UI only sets it on the popup it
    // renders — so entry uses native `@starting-style` (`starting:`) and exit keys
    // off that nested popup via `has-[]`. Scope the `has-[]` to `role=menu` /
    // `role=dialog`: Combobox item indicators also get `data-ending-style` while a
    // row unchecks, and a bare `:has([data-ending-style])` would fade the whole card
    // as if it were closing. When this card *is* the popup (Combobox), those
    // attributes land here; `data-starting-style` / `data-ending-style` cover that
    // path without breaking the wrapper path.
    "origin-(--transform-origin) transition-[transform,opacity] duration-150 ease-out",
    "starting:scale-95 starting:opacity-0",
    "data-starting-style:scale-95 data-starting-style:opacity-0",
    "data-ending-style:scale-95 data-ending-style:opacity-0",
    "has-[[role=menu][data-ending-style]]:scale-95 has-[[role=menu][data-ending-style]]:opacity-0",
    "has-[[role=dialog][data-ending-style]]:scale-95 has-[[role=dialog][data-ending-style]]:opacity-0",
  ),
  {
    variants: {
      // `anchor` matches the trigger width; `sm`/`md`/`lg` are the fixed Figma picker
      // widths; `auto` hugs its content with a small floor for compact menus; `menu`
      // is the dropdown menu's width range plus its own height cap. These stay per-
      // variant rather than on the shared base above: `lg` is 384px wide, so a shared
      // `max-w-80` ceiling would silently crush every large panel in the package.
      sizing: {
        // The 18rem height cap is not incidental to the width rule: `anchor` is what the combobox
        // listbox uses, and before it moved onto this shell `listboxPopupVariants` capped it at
        // `min(--available-height, 18rem)`. Without a cap here the base `max-h-(--available-height)`
        // lets a long option list grow to the whole viewport. Pagination's page-size menu is the
        // only other `anchor` consumer and sits far under the cap.
        anchor: "max-h-[min(var(--available-height),18rem)] min-w-(--anchor-width)",
        auto: "min-w-36",
        menu: "max-h-[min(var(--available-height),24rem)] max-w-80 min-w-48", // 192–320px wide, capped at 384px tall
        sm: "w-64", // 256px
        md: "w-72", // 288px
        lg: "w-96", // 384px
      },
    },
  },
);

export type OverlayPanelSizing = NonNullable<VariantProps<typeof overlayPanelVariants>["sizing"]>;

export type OverlayPanelProps = Omit<useRender.ComponentProps<"div">, "className" | "style"> & {
  /** Surface shadow depth (see `internal/surface`). */
  elevation: SurfaceVariantProps["elevation"];
  /** Surface corner radius (see `internal/surface`). */
  radius: SurfaceVariantProps["radius"];
  /**
   * Panel sizing — width for every value, plus a height cap for `anchor` and `menu`. `anchor`
   * matches the trigger and caps at 288px tall, `sm`/`md`/`lg` are the fixed picker widths, `auto`
   * hugs content with a floor, and `menu` is the dropdown menu's 192–320px range with a 384px
   * height cap. Omit for content width with no floor.
   */
  sizing?: OverlayPanelSizing;
  /** Sticky content pinned above the scroll body (e.g. a `DropdownSearch`). */
  header?: React.ReactNode;
  /** Sticky content pinned below the scroll body (e.g. a `DropdownFooter`). */
  footer?: React.ReactNode;
};

export function OverlayPanel({
  render,
  elevation,
  radius,
  sizing,
  header,
  footer,
  children,
  ...props
}: OverlayPanelProps) {
  const defaultProps: useRender.ElementProps<"div"> = {
    className: cx(surfaceVariants({ elevation, radius }), overlayPanelVariants({ sizing })),
    children: (
      <>
        {header}
        <ScrollArea orientation="vertical">{children}</ScrollArea>
        {footer}
      </>
    ),
  };
  return useRender({ defaultTagName: "div", render, props: mergeProps(defaultProps, props) });
}

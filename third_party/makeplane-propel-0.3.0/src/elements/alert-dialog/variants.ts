import { cva, cx, type VariantProps } from "class-variance-authority";

import { nodeSlotClass } from "../../internal/node-slot";
import { modalViewportClass, overlayCloseClass } from "../../internal/overlay-frame";
import { type StrictVariantProps } from "../../internal/variant-props";

// AlertDialog is a structural overlay primitive. It is always modal — outside-click and Escape
// dismissal stay disabled; explicit close controls (actions, corner dismiss) are the supported
// exits. Base UI drives every interactive state (open/closed, starting/ending transition styles)
// as data attributes. The one design axis the spec calls out is the leading icon badge's intent
// (danger / warning / info / success), which `AlertDialogIcon` exposes as a required `variant`.
// Backdrop is the shared `internal/` primitive (grafted in `components`).

export const alertDialogViewportVariants = cva(modalViewportClass);

// Popup: fixed 600px card (Figma). No padding — Body and Actions own their gutters so the
// footer can draw a full-bleed top border. `relative` + `overflow-clip` host the
// absolute corner dismiss. Height caps at min(740px, viewport−gutter) so short
// screens never spill (Dialog Modal pattern); 740 ≈ Figma body 680 + actions chrome.
export const alertDialogPopupVariants = cva(
  cx(
    "relative flex max-h-[min(740px,calc(100dvh-2rem))] w-150 max-w-[calc(100vw-2rem)] flex-col overflow-clip",
    "rounded-lg border-sm border-subtle bg-surface-1 shadow-raised-300 outline-none",
    "origin-(--transform-origin) transition-[opacity,transform] duration-200 motion-reduce:transition-none",
    "data-starting-style:scale-95 data-starting-style:opacity-0",
    "data-ending-style:scale-95 data-ending-style:opacity-0",
  ),
);

// Body: padded content stack (icon → intro → optional fields). Figma `max-h` 680px,
// further clamped to viewport−gutter−footer so actions stay visible under the popup cap.
export const alertDialogBodyVariants = cva(
  "flex max-h-[min(680px,calc(100dvh-2rem-5rem))] min-h-0 flex-col gap-4 overflow-y-auto overscroll-contain p-4",
);

// Header: stacks the leading icon badge above the intro (title + description). `pe-10` clears
// the intro under the absolute corner dismiss when no icon badge is present (Dialog pattern).
export const alertDialogHeaderVariants = cva("flex flex-col gap-4 pe-10");

// Icon: intent badge — soft tinted surface + 20px glyph via node-slot. Required
// `variant` states the confirmation's intent. Decorative (`aria-hidden` on the part).
// `self-start` keeps the badge hug-sized inside the Header's column flex (default
// `align-items: stretch` would paint a full-bleed tint bar).
export const alertDialogIconVariants = cva(
  cx(
    nodeSlotClass,
    "inline-flex items-center justify-center self-start rounded-lg p-2 [--node-size:var(--control-glyph-2xl)]",
  ),
  {
    variants: {
      variant: {
        danger: "bg-danger-subtle-hover text-icon-danger-secondary",
        warning: "bg-warning-secondary text-icon-warning-secondary",
        info: "bg-info-subtle-1 text-icon-info-secondary",
        success: "bg-success-subtle-1 text-icon-success-secondary",
      },
    },
  },
);

// Intro: title over description with the Figma 6px gap.
export const alertDialogIntroVariants = cva("flex min-w-0 flex-col gap-1.5");

// Title: Figma h5/medium (18px).
export const alertDialogTitleVariants = cva("text-h5-medium text-primary");

// Description: Figma body-xs / tertiary.
export const alertDialogDescriptionVariants = cva("text-body-xs-regular text-tertiary");

// Actions: footer row with a full-bleed top rule and 12px button gap. `shrink-0`
// keeps CTAs pinned when the body scrolls under the popup max-height.
export const alertDialogActionsVariants = cva(
  "flex shrink-0 justify-end gap-3 border-t border-subtle p-4",
);

// Corner dismiss chrome (20×20 ghost). Positioned by `AlertDialogCloseGroup`. Glyph size comes
// from the `<Icon size="sm" />` the caller passes — set it at the call site, not here: an
// `Icon`'s own `size` variant sets `--node-size` on its own span, which shadows any value set here.
// `before:` synthesizes a 24px hit target on the 20px box (IconButton `xs` rung pattern, WCAG 2.5.8).
export const alertDialogCloseVariants = cva(
  cx(
    overlayCloseClass,
    "relative size-5 rounded-sm before:absolute before:-inset-0.5 before:-z-10 before:content-['']",
  ),
);

// Pins the dismiss control to the popup's top-end corner (Figma ≈16px inset).
// `z-10` keeps it above scrolling body content (Dialog Modal pattern).
export const alertDialogCloseGroupVariants = cva("absolute inset-e-4 top-4 z-10");

export type AlertDialogIconVariant = NonNullable<
  VariantProps<typeof alertDialogIconVariants>["variant"]
>;
export type AlertDialogIconVariantProps = StrictVariantProps<typeof alertDialogIconVariants>;

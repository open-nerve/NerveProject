import { cva, cx, type VariantProps } from "class-variance-authority";

import { nodeSlotClass } from "../../internal/node-slot";
import { modalViewportClass } from "../../internal/overlay-frame";
import { type StrictVariantProps } from "../../internal/variant-props";

// Dialog is a structural overlay primitive. Base UI drives every interactive
// state (open/closed, starting/ending transition styles) as data attributes.
// Width (`size`) is the adjustable axis per Figma (`md` 800 / `lg` 1000; default
// `md`); every other structural chrome is baked in. Title/Description diverge from the shared
// overlay chrome (h5-medium + body-xs tertiary), so they live here rather than
// on `OverlayTitle`/`OverlayDescription`. Backdrop stays shared `internal/`.

export const dialogViewportVariants = cva(modalViewportClass);

const dialogPopupDefaultVariants = {
  size: "md",
} as const;

export const dialogPopupVariants = cva(
  cx(
    // chrome — relative so the absolute close group anchors; no padding/gap;
    // `DialogMain` / `DialogActions` own their regions so the footer border sits flush.
    "relative flex max-h-[min(740px,calc(100dvh-2rem))] max-w-[calc(100vw-2rem)] flex-col overflow-clip rounded-xl border-sm border-subtle bg-surface-1 shadow-raised-300 outline-none",
    // open/close animation — drop the tween when prefers-reduced-motion is on (Toast pattern)
    "origin-(--transform-origin) transition-[opacity,transform] duration-200 motion-reduce:transition-none",
    "data-starting-style:scale-95 data-starting-style:opacity-0",
    "data-ending-style:scale-95 data-ending-style:opacity-0",
  ),
  {
    variants: {
      // Width axis — Figma Modal Size: md = 800 px, lg = 1000 px. Defaults to md.
      size: {
        md: "w-200", // 800px
        lg: "w-250", // 1000px
      },
    },
    defaultVariants: dialogPopupDefaultVariants,
  },
);

// DialogMain: the padded top section (progression + heading + scrollable body).
// Content-sized like Figma's shrink-0 top block. Caps at min(680px, viewport−gutter) —
// same viewport math as the popup; `DialogActions` is shrink-0 so flex + `min-h-0` keep the
// footer visible without a hardcoded footer reservation. `DialogBody`'s `flex-1` absorbs
// leftover height once height-constrained. Equal `p-4` gutters match Figma; the absolute
// `DialogCloseGroup` overlays the top-end.
export const dialogMainVariants = cva(
  "flex max-h-[min(680px,calc(100dvh-2rem))] min-h-0 w-full flex-col gap-4 overflow-clip p-4",
);

// DialogHeader: stacks optional progression over the heading block. No close —
// dismiss lives in `DialogCloseGroup` on the popup. `pe-10` clears title/progression
// under the absolute dismiss without widening Main/Body gutters (Figma equal `p-4`).
export const dialogHeaderVariants = cva("flex flex-col gap-4 pe-10");

// DialogProgression: back affordance + step label row.
export const dialogProgressionVariants = cva(
  "flex h-5 items-center gap-1 text-caption-md-regular text-tertiary",
);

// DialogHeading: title-over-description block. Tight 6 px gap per Figma.
export const dialogHeadingVariants = cva("flex min-w-0 flex-col gap-1.5");

// DialogTitle: h5 medium primary — dialog-specific (diverges from OverlayTitle lg).
export const dialogTitleVariants = cva("text-h5-medium text-primary");

// DialogDescription: body-xs tertiary — dialog-specific (diverges from OverlayDescription).
export const dialogDescriptionVariants = cva("text-body-xs-regular text-tertiary");

// DialogBody: scrollable slot. Grows to fill Main; scrolls when content exceeds
// the popup max. No horizontal padding — Main owns the gutter.
export const dialogBodyVariants = cva("min-h-0 flex-1 overflow-y-auto overscroll-contain");

// DialogActions: footer with top border. Info helper at inline-start (flex-1 via
// `DialogInfo`); action buttons follow at the inline-end with a 12 px gap.
export const dialogActionsVariants = cva(
  // `justify-end` keeps CTAs on the inline-end when there is no info helper; `DialogInfo`'s
  // `flex-1` still fills the inline-start when present. Equal `p-4` matches Figma / Main gutters.
  "flex shrink-0 items-center justify-end gap-3 border-t border-subtle p-4",
);

// DialogInfo: optional footer helper — decorative icon + caption.
export const dialogInfoVariants = cva(
  "flex min-w-0 flex-1 items-center gap-1 text-caption-md-regular text-tertiary",
);

// DialogInfoIcon: 14 px decorative glyph slot inside DialogInfo.
export const dialogInfoIconVariants = cva(
  cx(nodeSlotClass, "shrink-0 text-icon-tertiary [--node-size:var(--control-glyph-xs)]"),
);

// DialogCloseGroup: pins the dismiss IconButton to the popup's top inline-end
// (Figma ~15 px inset → token spacing 4 = 16 px).
export const dialogCloseGroupVariants = cva("absolute inset-e-4 top-4 z-10");

export type DialogPopupSize = NonNullable<VariantProps<typeof dialogPopupVariants>["size"]>;
export type DialogPopupVariantProps = StrictVariantProps<
  typeof dialogPopupVariants,
  keyof typeof dialogPopupDefaultVariants
>;

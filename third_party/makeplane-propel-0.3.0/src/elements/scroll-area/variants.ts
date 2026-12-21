import { cva, type VariantProps } from "class-variance-authority";

import { type StrictVariantProps } from "../../internal/variant-props";

export const scrollAreaVariants = cva("relative flex min-h-0 flex-1 flex-col");
export const scrollAreaViewportVariants = cva(
  "min-h-0 flex-1 overscroll-contain rounded-[inherit] outline-none",
);
export const scrollAreaCornerVariants = cva("pointer-events-none bg-transparent");

const scrollAreaScrollbarDefaultVariants = {
  visibility: "auto",
  size: "sm",
} as const;

/**
 * Scrollbar track variants.
 *
 * - `visibility`: `auto` hides the scrollbar at rest (`opacity-0` + `pointer-events-none`) and
 *   reveals it on hover/scroll (`data-hovering` / `data-scrolling`); `always` keeps it permanently
 *   visible.
 * - `size`: Figma Scrollbar set — `sm` 12 px track / 4 px pad → 4 px thumb, `md` 14 / 4 → 6, `lg` 16
 *   / 4 → 8. Matches native `scrollbar-*` utilities. Gutter width stays stable across states (no
 *   rest→hover morph); Figma's end-hugged Default is intentionally not mirrored.
 *
 * Track stays transparent (specs + in-product example). Contrast changes live on the thumb tokens.
 */
export const scrollAreaScrollbarVariants = cva(
  [
    // Hover fades in over 150ms; scroll reveal snaps (Base UI sample: data-scrolling duration 0).
    "flex touch-none transition-opacity duration-150 ease-out select-none data-scrolling:duration-0",
    "data-[orientation=horizontal]:flex-col data-[orientation=vertical]:flex-row",
  ],
  {
    variants: {
      /**
       * `auto` — hidden at rest, visible on hover or while scrolling. `always` — permanently
       * visible.
       */
      visibility: {
        // Match Base UI hover-reveal: invisible rails must not steal edge hits.
        auto: [
          "pointer-events-none opacity-0",
          "data-hovering:pointer-events-auto data-hovering:opacity-100",
          "data-scrolling:pointer-events-auto data-scrolling:opacity-100",
        ],
        always: "opacity-100",
      },
      /**
       * Stable track gutter + cross-axis pad, both riding the `--scrollbar-track-*` /
       * `--scrollbar-pad` ladder tokens (`styles/variables.css`, mirrored by
       * `internal/scrollbar-scale.ts`) rather than a raw Tailwind step: `sm` — 12 → 4, `md` — 14 →
       * 6, `lg` — 16 → 8. Long-axis keeps a 2 px breath (`py-0.5` / `px-0.5`).
       */
      size: {
        sm: [
          "data-[orientation=vertical]:w-(--scrollbar-track-sm) data-[orientation=vertical]:px-(--scrollbar-pad) data-[orientation=vertical]:py-0.5",
          "data-[orientation=horizontal]:h-(--scrollbar-track-sm) data-[orientation=horizontal]:px-0.5 data-[orientation=horizontal]:py-(--scrollbar-pad)",
        ],
        md: [
          "data-[orientation=vertical]:w-(--scrollbar-track-md) data-[orientation=vertical]:px-(--scrollbar-pad) data-[orientation=vertical]:py-0.5",
          "data-[orientation=horizontal]:h-(--scrollbar-track-md) data-[orientation=horizontal]:px-0.5 data-[orientation=horizontal]:py-(--scrollbar-pad)",
        ],
        lg: [
          "data-[orientation=vertical]:w-(--scrollbar-track-lg) data-[orientation=vertical]:px-(--scrollbar-pad) data-[orientation=vertical]:py-0.5",
          "data-[orientation=horizontal]:h-(--scrollbar-track-lg) data-[orientation=horizontal]:px-0.5 data-[orientation=horizontal]:py-(--scrollbar-pad)",
        ],
      },
    },
    defaultVariants: scrollAreaScrollbarDefaultVariants,
  },
);

type ScrollAreaScrollbarVariantConfig = VariantProps<typeof scrollAreaScrollbarVariants>;

/**
 * Controls when the scrollbar track is visible.
 *
 * @default "auto"
 */
export type ScrollAreaScrollbarVisibility = NonNullable<
  ScrollAreaScrollbarVariantConfig["visibility"]
>;

/**
 * Scrollbar gutter size (Figma Scrollbar set → propel `size`). Stable full gutter; cross-axis pad
 * matches native `scrollbar-*`: `sm` — 12 px / 4 → 4 px thumb; `md` — 14 / 4 → 6; `lg` — 16 / 4 →
 * 8. The long axis keeps its own fixed 2 px breath regardless of size.
 *
 * @default "sm"
 */
export type ScrollAreaScrollbarSize = NonNullable<ScrollAreaScrollbarVariantConfig["size"]>;

export type ScrollAreaScrollbarVariantProps = StrictVariantProps<
  typeof scrollAreaScrollbarVariants,
  keyof typeof scrollAreaScrollbarDefaultVariants
>;

/** Scrollbar thumb: pill on `--scrollbar-thumb*`, darker on hover / while dragging. */
export const scrollAreaThumbVariants = cva(
  "flex-1 rounded-full bg-scrollbar-thumb transition-colors hover:bg-scrollbar-thumb-hover active:bg-scrollbar-thumb-active",
);

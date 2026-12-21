import { cva, cx, type VariantProps } from "class-variance-authority";

import { type StrictVariantProps } from "../../internal/variant-props";

// "Always the same" per Figma design spec (issue #142):
// - Medium (md) border-radius
// - Inline-flex layout with centered content
// - Height, horizontal padding, font size per size step
// - Font weight
// - Single-line text (no wrapping)
// - Hover/press/disabled/loading visual treatment
// - Leading/trailing node position (inline-start / inline-end), sized per size step
//
// "Depends (adjustable)" → props: label (children), leading/trailing node, size,
// variant (PillButton outline|soft), disabled, and which interactive part (PillButton vs
// IconPill). size/variant have no sensible default on elements, so they are required — no cva
// `defaultVariants`.

// Shared structural base baked into every pill container cva below.
const pillBase =
  "inline-flex shrink-0 items-center justify-center rounded-md border-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent-strong";

// Shared label-pill base (PillButton): the rung's node scale and per-size height/padding/font. The
// truncation cap (150px per Figma) lives on the container cva, not here.
// No vertical padding: the fixed per-size heights own the box, and the label's line box
// (14.4–20px) already overran a `py-1` at every step — the padding was inert CSS that
// `items-center` silently absorbed.
// Glyph rides the rung tokens (14px at `xs`/`sm`, 16px at `md` — the with-text ramp). The tight gap/px are the chip design, deliberately narrower than a button's.
const labelPillBase = cx(pillBase, "gap-1");

// A step's text size follows its row height, the way it does on the other label chips:
// 20px -> 12, 24px -> 13, 28px -> 13. The 28px step used to be 14, which read a step large
// beside the other 28px rows (Button `md`, a menu row, a 28px bordered control).
const labelPillSize = {
  // 20px painted, 24px pointer target via the `::before` ring (WCAG 2.5.8); `pillBase` is not
  // positioned, so the step adds its own `relative` — same shape as IconPill's `xs`.
  xs: "relative h-(--control-height-xs) px-1.5 text-caption-md-regular [--node-size:var(--control-glyph-xs)] before:absolute before:-inset-0.5 before:-z-10 before:content-['']",
  sm: "h-(--control-height-sm) px-1.5 text-body-xs-regular [--node-size:var(--control-glyph-sm)]",
  md: "h-(--control-height-md) px-2 text-body-xs-regular [--node-size:var(--control-glyph-md)]",
} as const;

// ─── Containers (one styled element each) ────────────────────────────────────

export const pillButtonVariants = cva(
  [labelPillBase, "max-w-[150px] cursor-pointer text-secondary"],
  {
    variants: {
      size: labelPillSize,
      // Figma PillButton mirrors Button variant chrome (control-chrome):
      // `outline` ≈ secondary (bordered + layer-2), `soft` ≈ tertiary (borderless + layer-3).
      // Disabled/loading stay transparent per the pill Figma (not button's layer-disabled fill).
      variant: {
        outline: [
          "border-subtle-1 bg-layer-2",
          "hover:border-strong hover:bg-layer-2-hover",
          "active:border-strong active:bg-layer-2-active active:text-primary",
          "disabled:cursor-not-allowed disabled:border-subtle-1 disabled:bg-layer-transparent disabled:text-disabled",
          "aria-busy:cursor-default aria-busy:border-subtle-1 aria-busy:bg-layer-transparent aria-busy:text-disabled",
        ],
        soft: [
          "border-transparent bg-layer-3",
          "hover:bg-layer-3-hover",
          "active:bg-layer-3-active active:text-primary",
          "disabled:cursor-not-allowed disabled:bg-layer-transparent disabled:text-disabled",
          "aria-busy:cursor-default aria-busy:bg-layer-transparent aria-busy:text-disabled",
        ],
      },
    },
  },
);

// No `defaultVariants` today, so every axis is required.
export type PillButtonVariantProps = StrictVariantProps<typeof pillButtonVariants>;
type PillButtonVariantConfig = VariantProps<typeof pillButtonVariants>;
export type PillButtonEmphasis = NonNullable<PillButtonVariantConfig["variant"]>;

export const iconPillVariants = cva(
  [
    pillBase,
    "cursor-pointer border-subtle-1 bg-layer-2 text-icon-secondary",
    "hover:border-strong hover:bg-layer-2-hover",
    "active:border-strong active:bg-layer-2-active",
    "disabled:cursor-not-allowed disabled:border-subtle-1 disabled:bg-layer-transparent disabled:text-icon-disabled",
    "aria-busy:cursor-default aria-busy:border-subtle-1 aria-busy:bg-layer-transparent aria-busy:text-icon-disabled",
  ],
  {
    variants: {
      size: {
        // 20x20 painted, 24x24 pointer target via a transparent `::before` ring — same reasoning
        // as `IconButton`'s `xs`: an icon-only control has no label to carry the width.
        // `pillBase` is not positioned, so this step adds its own `relative`.
        xs: "relative size-(--control-height-xs) [--node-size:var(--control-glyph-xs)] before:absolute before:-inset-0.5 before:-z-10 before:content-['']",
        sm: "size-(--control-height-sm) [--node-size:var(--control-glyph-sm)]",
        md: "size-(--control-height-md) [--node-size:var(--control-glyph-md)]",
      },
    },
  },
);

// No `defaultVariants` today, so every axis is required.
export type IconPillVariantProps = StrictVariantProps<typeof iconPillVariants>;

// ─── Inline parts (one element each) ─────────────────────────────────────────

// The single-line label inside a label pill. `min-w-0` lets it shrink and `truncate`
// keeps it on one line per the Figma spec.
export const pillLabelVariants = cva("min-w-0 truncate");

export type PillSize = NonNullable<PillButtonVariantConfig["size"]>;

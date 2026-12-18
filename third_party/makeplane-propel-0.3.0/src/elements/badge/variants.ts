import { cva, type VariantProps } from "class-variance-authority";

import { type StrictVariantProps } from "../../internal/variant-props";

// Badge is the small rounded pill of inline text (a status tag, a "Paid"/"Free"
// label). Per the designer spec on the Badge issue, every part's static chrome lives
// in cva here so each part stays a single styled element with no `className` at the
// boundary.
//
// "Always the same" (baked into the base of `badgeVariants`):
//   pill shape (rounded-full), inline-flex with centered content, the gap between
//   icon/label/dismiss, single-line text (whitespace-nowrap), and the medium weight and
//   line-height — the last two now carried by the per-size `caption-md`/`body-xs` token.
//
// "Depends (adjustable)" — exposed as required cva variants:
//   - size: S / Base → `xs` / `sm` (height, horizontal padding, text size, node size)
//   - variant: color/sentiment (neutral, grey, brand, …)
export const badgeVariants = cva(
  "inline-flex w-fit shrink-0 items-center justify-center gap-1 rounded-sm whitespace-nowrap",
  {
    variants: {
      // Figma Size axis. Each step sets height, horizontal padding, text size, and the
      // CSS custom property `--node-size` consumed by the node-slot children.
      size: {
        // The retired 18px step is gone: 18px was a height that existed nowhere else in the
        // library (the ladder's floor is 20px), and Badge's own alignment argument — a 20px
        // row is text/12 everywhere it appears — applies to it unchanged. Use `xs`.
        // 20px tall, 6px x-padding, text/12, 14px nodes — the ladder's xs rung.
        xs: "h-(--control-height-xs) px-1.5 text-caption-md-medium [--node-size:var(--control-glyph-xs)]",
        // 24px tall, 8px x-padding, text/13, 14px nodes (`--control-glyph-sm`) — matching
        // every other text-bearing 24px row: Button `sm`, Pill `sm`, the contained tab.
        sm: "h-(--control-height-sm) px-2 text-body-xs-medium [--node-size:var(--control-glyph-sm)]",
      },
      // Figma Color/sentiment axis (`danger` = Figma's "Error"). Label-hue variants map to
      // `bg-label-*`/`text-label-*` utilities; semantic variants (brand/info/success/warning/danger)
      // map to the matching subtle background + primary text tokens — no arbitrary hex.
      variant: {
        neutral: "bg-layer-3 text-label-grey-text",
        grey: "bg-label-grey-bg text-label-grey-text",
        brand: "bg-accent-subtle text-accent-primary",
        info: "bg-info-subtle text-info-primary",
        indigo: "bg-label-indigo-bg text-label-indigo-text",
        success: "bg-success-subtle text-success-primary",
        emerald: "bg-label-emerald-bg text-label-emerald-text",
        warning: "bg-warning-subtle text-warning-primary",
        yellow: "bg-label-yellow-bg text-label-yellow-text",
        danger: "bg-danger-subtle text-danger-primary",
        crimson: "bg-label-crimson-bg text-label-crimson-text",
        orange: "bg-label-orange-bg text-label-orange-text",
      },
    },
  },
);

type BadgeVariantConfig = VariantProps<typeof badgeVariants>;
export type BadgeSize = NonNullable<BadgeVariantConfig["size"]>;
export type BadgeVariant = NonNullable<BadgeVariantConfig["variant"]>;
export type BadgeVariantProps = StrictVariantProps<typeof badgeVariants>;

// The badge's text label. Single-line (the base already sets `whitespace-nowrap`); kept
// as its own region so the label and leading/trailing icons compose as siblings.
export const badgeLabelVariants = cva("min-w-0");

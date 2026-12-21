import { cva, cx, type VariantProps } from "class-variance-authority";

// The inline text-link look (Figma "Link"): `AnchorButton` wears it — a `<button>` action by
// default, or a real `<a>` via `render`/`nativeButton={false}`. The link palette is by
// `variant` (blue primary / muted secondary), text size by `size`. Underline lives on the
// label part (Figma: underline spans the text only, not the flanking icons). Carries both
// `disabled` (button) and `aria-disabled` (anchor) so it styles either element. Compose nothing —
// it is the whole look; each surface just renders its element with this className.
export const linkChromeVariants = cva(
  cx(
    "group inline-flex cursor-pointer items-center gap-1 rounded-xs transition-colors outline-none",
    "focus-visible:ring-2 focus-visible:ring-accent-strong focus-visible:ring-offset-1",
    // Figma disabled keeps the underline — only the color mutes to `text-disabled`.
    "disabled:cursor-not-allowed disabled:text-disabled",
    "aria-disabled:cursor-not-allowed aria-disabled:text-disabled",
    "aria-busy:cursor-default aria-busy:text-disabled",
  ),
  {
    variants: {
      variant: {
        primary: "text-link-primary hover:text-link-primary-hover",
        // The muted link rests at `tertiary` and darkens two steps to `primary` on hover — a wider
        // default→hover gap than `secondary`→`primary` gave, so the hover reads clearly.
        secondary: "text-tertiary hover:text-primary",
      },
      // `AnchorButton` is a link-styled Button (rule 6d), so a step here means what the same step
      // means on `buttonGeometryVariants` — type 12·13·13·14, and now the glyph too. It used to run
      // a private 12/14/16/20 column, the only sized family off the ladder in both directions: 12px
      // at `xs` was the library's sole sub-14 glyph, and `lg` ran two steps over. Inline text
      // carries no height, so the steps only differ visibly in type — but the pairing that matters
      // is a link sitting beside a button of the same size, which is exactly what disagreed.
      size: {
        xs: "text-caption-md-regular [--node-size:var(--control-glyph-xs)]",
        sm: "text-body-xs-regular [--node-size:var(--control-glyph-sm)]",
        md: "text-body-xs-regular [--node-size:var(--control-glyph-md)]",
        lg: "text-body-sm-regular [--node-size:var(--control-glyph-lg)]",
      },
    },
  },
);

export type LinkChromeVariantProps = VariantProps<typeof linkChromeVariants>;

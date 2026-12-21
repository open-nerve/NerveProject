import { cva, cx, type VariantProps } from "class-variance-authority";

import { controlGroupClass, controlSize } from "../../internal/control-group";
import { controlInputClass } from "../../internal/control-input";
import { type StrictVariantProps } from "../../internal/variant-props";

export const inputVariants = cva(cx(controlInputClass, "flex-1 disabled:opacity-60"), {
  variants: {
    size: {
      lg: "text-body-sm-regular",
      xl: "text-body-sm-regular",
      "2xl": "text-body-md-regular",
    },
  },
});

type InputVariantConfig = VariantProps<typeof inputVariants>;

export type InputSize = NonNullable<InputVariantConfig["size"]>;

export type InputVariantProps = StrictVariantProps<typeof inputVariants>;

// The bordered group that frames the input + its inline icon slots: the shared field-control
// surface (`focus: within`) + input geometry (radius/px per size), hover, transition,
// and the descendant-`:disabled` muting (disabled lives on the inner `<input>`). Danger isn't a
// prop — the surface recolors its border off the wrapped control's `data-invalid`.
// Pad, gap and radius ride the rung tokens: side padding = (h − 8) / 2, the gap follows the
// glyph, and the corner steps 6 → 8px at the 36px rung.
export const inputGroupVariants = cva(cx(controlGroupClass, "w-full items-center"), {
  variants: {
    size: {
      lg: cx(
        controlSize.lg,
        "gap-(--control-gap-lg) rounded-(--control-radius-lg) px-(--control-padding-x-lg)",
      ),
      xl: cx(
        controlSize.xl,
        "gap-(--control-gap-xl) rounded-(--control-radius-xl) px-(--control-padding-x-xl)",
      ),
      "2xl": cx(
        controlSize["2xl"],
        "gap-(--control-gap-2xl) rounded-(--control-radius-2xl) px-(--control-padding-x-2xl)",
      ),
    },
  },
});

export type InputGroupVariantProps = StrictVariantProps<typeof inputGroupVariants>;

import { cva, cx, type VariantProps } from "class-variance-authority";

import { optionGroupVariants } from "../../internal/option-group";
import { type StrictVariantProps } from "../../internal/variant-props";

export const radioVariants = cva(
  cx(
    "flex size-4 shrink-0 items-center justify-center rounded-full border-sm border-current bg-layer-1",
    // `duration-100`, matching Checkbox/Switch: one snappy fill speed across every small toggle
    // control.
    "text-icon-tertiary transition-colors duration-100 outline-none",
    "data-checked:text-icon-accent-primary",
    // Base UI's `Field.Root` stamps `data-invalid` on every radio in the group off field validity,
    // same as Checkbox (`internal/checkbox-box.ts`). Scoped to `not-data-checked` for the same
    // reason Checkbox is: only the still-unanswered options should read as wrong, not the one the
    // user already picked.
    "data-invalid:not-data-checked:text-icon-danger-primary",
    "focus-visible:ring-2 focus-visible:ring-accent-strong focus-visible:ring-offset-2",
    "data-disabled:cursor-not-allowed data-disabled:text-icon-disabled data-disabled:opacity-60",
    // Same-property tie against `data-checked:text-icon-accent-primary` above: without this
    // compound selector, which color wins a checked+disabled ring depends on Tailwind's internal
    // variant-emission order rather than source order (Checkbox hardens the identical collision
    // in `internal/checkbox-box.ts` the same way).
    "data-disabled:data-checked:text-icon-disabled",
  ),
);

// The inner dot: 8px (`size-2`) filled with the Root's `currentColor`, only present while selected
// (Base UI mounts the Indicator when checked).
export const radioIndicatorVariants = cva("size-2 rounded-full bg-current");

export const radioGroupVariants = optionGroupVariants;

export type RadioGroupDensity = NonNullable<VariantProps<typeof radioGroupVariants>["density"]>;

export type RadioGroupVariantProps = StrictVariantProps<typeof radioGroupVariants>;

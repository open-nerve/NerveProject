import { cva, cx, type VariantProps } from "class-variance-authority";

import { controlSize } from "../../internal/control-group";
import { fieldControlSurfaceVariants } from "../../internal/field-control-surface";
import { itemIndicatorClass } from "../../internal/item-indicator";
import { type StrictVariantProps } from "../../internal/variant-props";

// The field region that stacks the label over the trigger as a column. Holds the
// gap between `SelectLabel` and `SelectTrigger`; sizes to its widest child (the
// trigger carries `min-w-72`) so the label never forces the column wider.
export const selectFieldVariants = cva("flex w-fit flex-col gap-1.5");

// The visible label above the trigger. Steps with the trigger's own size axis so a hand-composed
// select never pairs a 14px value with a 13px label: the `lg` trigger (32px, body-sm) takes the
// 13px label every field wrapper uses at its smallest rung, and the `xl`/`2xl` triggers (36/40px,
// body-sm/body-md) take the 14px label `FieldLabel` renders at the same control height.
export const selectLabelVariants = cva("text-primary", {
  variants: {
    size: {
      lg: "text-body-xs-medium",
      xl: "text-body-sm-medium",
      "2xl": "text-body-sm-medium",
    },
  },
});

// Figma "Prominence": `secondary` is the bordered `layer-2` surface (matches IconToggle's own
// secondary/ghost vocabulary for the same raised-vs-transparent look); `ghost` drops the border and
// fill for a trigger that sits directly on its parent surface (e.g. inline in a toolbar row).
export const selectTriggerDefaultVariants = { variant: "secondary" } as const;

// The trigger wraps the selected value + trailing icon in a single flex row.
// Height, text size, and icon size track the size axis (Figma "Size").
export const selectTriggerVariants = cva(
  cx(
    // 288px (`min-w-72`) — the nearest scale step to Figma's 290px demonstrated width, floor
    // only: the trigger still grows for longer content or a wider container (matches Combobox's
    // own `min-w-64` convention).
    "group/control flex min-w-72 items-center justify-between text-primary outline-none",
    // `group/control` is the name Icon's `placeholder`/`secondary` tints read for focus-brighten
    // and disabled-dim (same contract Combobox/Input get via `controlGroupClass`). Only the group
    // name — not the rest of `controlGroupClass`, which would re-apply the bordered surface onto
    // ghost. Mirror `controlGroupClass`'s `data-disabled` guards: `:hover` still matches a disabled
    // trigger, so without these the rest hover paints on a control that should read flat.
    "data-disabled:cursor-not-allowed data-disabled:text-disabled data-disabled:ring-0",
  ),
  {
    variants: {
      // Figma "Prominence" axis.
      variant: {
        secondary: cx(
          // The trigger is itself the focusable element → `focus: visible`.
          fieldControlSurfaceVariants({ focus: "visible" }),
          "hover:border-strong hover:bg-layer-2-hover",
          "data-disabled:border-subtle data-disabled:bg-layer-2 data-disabled:hover:border-subtle data-disabled:hover:bg-layer-2",
        ),
        ghost: cx(
          // Figma's ghost never paints a border or ring — open/focus and invalid both stay flat,
          // matching `IconToggle`'s own ghost precedent (`active:bg-layer-transparent-active`):
          // open/focused shows only the transparent-active fill; invalid shows only via the danger
          // helper text below, not the trigger itself. Open is `data-popup-open` (focus often
          // moves into the list, so `:focus-visible` alone would leave the trigger looking closed).
          "border border-transparent bg-layer-transparent",
          "focus-visible:bg-layer-transparent-active data-popup-open:bg-layer-transparent-active",
          "hover:bg-layer-transparent-hover",
          "data-disabled:border-transparent data-disabled:bg-transparent data-disabled:hover:bg-transparent",
        ),
      },
      // Figma "Size" axis: three trigger heights with matching text and icon sizes.
      // Pad/gap/radius ride the rung tokens, matching the input frames at every rung.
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
    defaultVariants: selectTriggerDefaultVariants,
  },
);

// The selection checkmark slot inside an item: a node-slot tinted to the accent.
// Always left-aligned per the Figma spec; the 1rem grid column in the shared listbox
// item (`internal/listbox-item`) reserves the space whether the indicator shows or not.
export const selectItemIndicatorVariants = cva(itemIndicatorClass);

// The trigger's single-line value text. `flex-1 min-w-0` (Figma's own `flex-[1_0_0] min-w-px`)
// lets it grow to fill the row and shrink to truncate — without `flex-1`, the trigger's
// `justify-between` only looks correct by accident when there are exactly two children (value +
// chevron); adding a leading icon makes justify-content distribute the extra space as a gap
// before the value instead of after it, pushing the text toward the middle of the box. `text-start`
// overrides the browser's default `text-align: center` on `<button>` (inherited by this span),
// which otherwise centers the value text inside its own flex-1 box regardless of the fix above.
// `truncate` keeps it on one line per the Figma spec — matching `PillLabel`/`ToggleLabel`'s own
// single-line-label treatment — instead of wrapping and growing the trigger past its fixed
// control height.
export const selectValueVariants = cva("min-w-0 flex-1 truncate text-start");

export type SelectTriggerSize = NonNullable<VariantProps<typeof selectTriggerVariants>["size"]>;

export type SelectTriggerVariant = NonNullable<
  VariantProps<typeof selectTriggerVariants>["variant"]
>;

export type SelectTriggerVariantProps = StrictVariantProps<
  typeof selectTriggerVariants,
  keyof typeof selectTriggerDefaultVariants
>;

export type SelectLabelSize = NonNullable<VariantProps<typeof selectLabelVariants>["size"]>;

export type SelectLabelVariantProps = StrictVariantProps<typeof selectLabelVariants>;

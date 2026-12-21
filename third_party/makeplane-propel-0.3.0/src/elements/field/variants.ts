import { cva, cx, type VariantProps } from "class-variance-authority";

import { type StrictVariantProps } from "../../internal/variant-props";

export type { InputSize } from "../input/variants";

export const fieldVariants = cva("flex flex-col gap-1.5");

export const fieldLabelVariants = cva(cx("inline-flex items-center gap-0.5", "text-primary"), {
  variants: {
    size: {
      lg: "text-body-xs-medium",
      xl: "text-body-sm-medium",
      "2xl": "text-body-sm-medium",
    },
    inset: {
      true: "",
      false: "",
    },
  },
  compoundVariants: [
    { size: "lg", inset: true, class: "pt-[7px]" },
    { size: "xl", inset: true, class: "pt-[9px]" },
    { size: "2xl", inset: true, class: "pt-[13px]" },
  ],
});

type FieldLabelVariantConfig = VariantProps<typeof fieldLabelVariants>;

export type FieldSize = NonNullable<FieldLabelVariantConfig["size"]>;

export type FieldLabelVariantProps = StrictVariantProps<typeof fieldLabelVariants>;

// The required `*` marker rendered after the label text. Decorative (the control's
// `required` carries the semantics), tinted danger per the Figma spec. Fixed at 9px regardless of
// the label's own size (lg/xl/2xl) — Figma renders the same small mark at every step, never scaling
// it up with the label text.
export const fieldLabelRequiredMarkerVariants = cva("text-caption-2xs-regular text-danger-primary");

// The label + description column for a single choice option (checkbox/radio/switch row). The
// explicit 20px line box (`leading-5`) pairs with the 20px control slot
// (`fieldItemControlGroupVariants`) so the control centers on the label's first line.
export const fieldItemContentVariants = cva("flex min-w-0 flex-col gap-1 leading-5");

// The control slot of a choice option row: a 20px-tall box matching the label's first line box
// (`fieldItemContentVariants`' `leading-5`), centering any control height (radio/checkbox 16px,
// switch 14–18px) against that line — even when the label wraps or a description follows.
export const fieldItemControlGroupVariants = cva("flex h-5 shrink-0 items-center");

export const fieldDescriptionVariants = cva("text-tertiary", {
  variants: {
    size: {
      lg: "text-caption-md-regular",
      xl: "text-body-xs-regular",
      "2xl": "text-body-xs-regular",
    },
  },
});

export type FieldDescriptionVariantProps = StrictVariantProps<typeof fieldDescriptionVariants>;

export const fieldErrorVariants = cva("text-danger-primary", {
  variants: {
    size: {
      lg: "text-caption-md-regular",
      xl: "text-body-xs-regular",
      "2xl": "text-body-xs-regular",
    },
  },
});

export type FieldErrorVariantProps = StrictVariantProps<typeof fieldErrorVariants>;

// The control + helper-text column shared by the input and textarea fields (orientation-aware).
export const fieldControlContentVariants = cva("flex flex-col", {
  variants: {
    orientation: {
      vertical: "w-full",
      horizontal: "min-w-0 flex-1 gap-2",
    },
    size: {
      lg: "",
      xl: "",
      "2xl": "",
    },
  },
  compoundVariants: [
    // Vertical control-to-helper-text gap steps with size (6px at lg, 8px at xl/2xl); horizontal
    // stays a flat 8px regardless of size, per the Figma spec.
    { orientation: "vertical", size: "lg", class: "gap-1.5" },
    { orientation: "vertical", size: "xl", class: "gap-2" },
    { orientation: "vertical", size: "2xl", class: "gap-2" },
  ],
});

export type FieldControlContentVariantProps = StrictVariantProps<
  typeof fieldControlContentVariants
>;

export const fieldItemVariants = cva(
  cx(
    "flex min-w-0 items-start gap-2 rounded-sm px-2 py-1 text-primary transition-colors",
    "data-disabled:cursor-not-allowed data-disabled:opacity-60",
    "not-data-disabled:hover:bg-layer-transparent-hover",
  ),
);

export const fieldLabelGroupVariants = cva("flex flex-col", {
  variants: {
    orientation: {
      vertical: "w-full",
      horizontal: "min-w-0 flex-1 gap-1",
    },
    size: {
      lg: "",
      xl: "",
      "2xl": "",
    },
  },
  compoundVariants: [
    // Vertical label-to-description gap steps with size (4px at lg, 2px at xl/2xl); horizontal
    // stays a flat 4px regardless of size, per the Figma spec.
    { orientation: "vertical", size: "lg", class: "gap-1" },
    { orientation: "vertical", size: "xl", class: "gap-0.5" },
    { orientation: "vertical", size: "2xl", class: "gap-0.5" },
  ],
});

export type FieldLabelGroupVariantProps = StrictVariantProps<typeof fieldLabelGroupVariants>;

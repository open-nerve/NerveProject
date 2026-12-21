import { cva, cx } from "class-variance-authority";

import { disclosureTriggerClass } from "../../internal/disclosure-trigger";

// Collapsible is a structural disclosure primitive (the single-item form that
// Accordion generalizes). The Figma spec only defines collapsed/expanded states
// (plus an optional leading icon as content), which Base UI drives as state — so
// there are no styling axes (variant/size) to expose. The cva pairings below hold
// the static chrome so every part is styled in one place, with no `className` at
// the boundary.

export const collapsibleVariants = cva(
  // Full width so centered hosts (docs `ComponentExample`) don't shrink-wrap to the
  // title cluster when closed and jump when the panel opens wider.
  "w-full",
);

export const collapsibleHeaderVariants = cva("flex w-full");

// `--node-size:1rem` sizes a leading icon (`size="inherit"`) — declared here, on
// collapsible's own trigger, not on the shared `disclosureTriggerClass` (see its
// comment). The trailing chevron is unaffected: `DisclosureIndicator`'s `size="sm"`
// re-declares `--node-size` on itself (14px per Figma).
export const collapsibleTriggerVariants = cva(
  cx(
    disclosureTriggerClass,
    // `flex-1 min-w-0` fills `CollapsibleHeader` so leftover space stays the toggle hit target
    // while a trailing action sits at the inline-end. Without a header parent, `display: flex`
    // already blockifies the button so it still spans the root.
    "min-w-0 flex-1 bg-layer-transparent px-3 py-2 [--node-size:var(--control-glyph-lg)]",
  ),
);

export const collapsibleTriggerTrailingVariants = cva("flex shrink-0 items-center gap-2 pe-3");

// The trigger's label. Unlike accordion (title grows so the caret sits at the
// inline-end), Figma packs `[icon?][title][chevron]` as a content cluster —
// no `flex-1`. Figma's sample title is `whitespace-nowrap` + `shrink-0` (short
// demo copy); we keep `min-w-0` and allow wrap so long labels don't overflow —
// same usability choice as Accordion's `disclosureTriggerTitleClass`.
export const collapsibleTriggerTitleVariants = cva("min-w-0 text-start");

export const collapsiblePanelVariants = cva(
  cx(
    // Base UI exposes the panel's natural size as `--collapsible-panel-height`;
    // transition from it to 0 on the starting/ending styles for a smooth collapse.
    // Geometry/animation only — Figma body type lives on `CollapsiblePanelContent` so
    // consumers like `ListSection` (children directly in the panel) do not inherit
    // Collapsible prose tokens.
    "h-(--collapsible-panel-height) overflow-hidden",
    "transition-[height] duration-200 ease-out",
    "data-ending-style:h-0 data-starting-style:h-0",
  ),
);

// Padded inner content + Figma body prose. Padding and type live here, never on the
// height-animating `CollapsiblePanel` (padding there would offset measured height;
// type on the panel would leak into List section bodies).
export const collapsiblePanelContentVariants = cva(
  cx("px-3 pt-1.5 pb-3", "text-body-xs-regular text-secondary"),
);

import { cva, cx, type VariantProps } from "class-variance-authority";

import { nodeSlotClass } from "../../internal/node-slot";
import { type StrictVariantProps } from "../../internal/variant-props";

// Table is a structural data primitive. The designer locked two layout looks (Figma
// "Table" vs "Spreadsheet") as the only `variant` axis, and baked everything else
// (header chrome, cell padding, row hover, sort-indicator position, focus ring) into
// the component so every table stays consistent. Every part's className lives here as
// a cva pairing, so no part takes a `className` at its boundary.

// The rounded, hairline scroll frame around the `<table>`. The ready-made grafts the Base UI
// ScrollArea.Root onto this styled frame via `render`.
export const tableScrollAreaVariants = cva(
  "relative flex max-h-full w-full flex-col overflow-hidden rounded-lg border border-subtle bg-surface-1",
);

// The scroll viewport that the `<table>` lives in. The `group/table-viewport` marker lets pinned
// heads/cells read Base UI's `data-overflow-x-start`/`data-overflow-x-end` scroll state to cast
// their directional shadow only while content is scrolled behind them.
export const tableScrollAreaViewportVariants = cva(
  cx(
    "group/table-viewport min-h-0 flex-1 overscroll-contain rounded-[inherit] outline-none",
    "focus-visible:ring-2 focus-visible:ring-accent-strong focus-visible:ring-inset",
  ),
);

// The `<table>` element itself.
export const tableVariants = cva(
  "w-full caption-bottom border-collapse text-body-xs-regular text-primary",
);

// `<thead>` / `<tbody>` carry no chrome of their own; the cva keeps every part styled
// in one place even when the pairing is empty.
export const tableHeaderVariants = cva("");

export const tableBodyVariants = cva("");

// A `<tr>` shared by thead + tbody. Body rows get the hover tint (an "always"); header rows also
// use this part, but heads paint `bg-layer-1` so the tint is masked. The `body-row` group name is
// kept so pinned cells can read `group-hover/body-row` / `group-last/body-row`.
export const tableRowVariants = cva("group/body-row bg-layer-2 hover:bg-layer-2-hover");

// Directional pin shadows: cast from an `::after` box (Chrome skips `box-shadow` on cells under
// `border-collapse: collapse`). Shared by head + cell; only paints while the viewport reports
// overflow behind that edge (and flips with writing direction).
const pinnedOverflowShadowStart = cx(
  "after:pointer-events-none after:absolute after:inset-0 after:[clip-path:inset(0_-80px)]",
  "group-data-overflow-x-start/table-viewport:after:shadow-direction-right",
  "rtl:group-data-overflow-x-start/table-viewport:after:shadow-direction-left",
);
const pinnedOverflowShadowEnd = cx(
  "after:pointer-events-none after:absolute after:inset-0 after:[clip-path:inset(0_-80px)]",
  "group-data-overflow-x-end/table-viewport:after:shadow-direction-left",
  "rtl:group-data-overflow-x-end/table-viewport:after:shadow-direction-right",
);

// A header cell (`<th>`). `variant` is the table look; the row/edge borders come from
// the surrounding `Table`'s variant via `pinned`/`edge`. Sticky to the top so the
// header stays visible while the body scrolls (an "always").
export const tableHeadVariants = cva(
  cx(
    "sticky top-0 h-[38px] px-3 py-2 text-start align-middle",
    "bg-layer-1 text-caption-md-semibold text-tertiary",
  ),
  {
    variants: {
      // The surrounding table look, which decides this cell's borders.
      variant: {
        table: "border-b border-subtle",
        spreadsheet: "border-e-[0.5px] border-b-[0.5px] border-subtle last:border-e-0",
      },
      // Pin this header to an inline edge while the body scrolls sideways.
      pinned: {
        none: "z-20",
        start: cx(
          "sticky inset-s-0 z-30 border-e-[0.5px] border-subtle",
          pinnedOverflowShadowStart,
        ),
        end: cx("sticky inset-e-0 z-30 border-s-[0.5px] border-subtle", pinnedOverflowShadowEnd),
      },
    },
  },
);

// A data cell (`<td>`). `variant` decides its borders; `pinned` makes it stick to an
// inline edge (carrying its own background so scrolled content does not show through).
export const tableCellVariants = cva("h-[38px] align-middle", {
  variants: {
    variant: {
      table: "border-b-[0.5px] border-subtle group-last/body-row:border-b-0",
      spreadsheet:
        "border-e-[0.5px] border-b-[0.5px] border-subtle group-last/body-row:border-b-0 last:border-e-0",
    },
    pinned: {
      none: "",
      start: cx(
        "sticky inset-s-0 z-10 border-e-[0.5px] border-subtle bg-layer-2 group-hover/body-row:bg-layer-2-hover",
        pinnedOverflowShadowStart,
      ),
      end: cx(
        "sticky inset-e-0 z-10 border-s-[0.5px] border-subtle bg-layer-2 group-hover/body-row:bg-layer-2-hover",
        pinnedOverflowShadowEnd,
      ),
    },
    // Cells that host a full-cell trigger (editable/action) drop their own padding so
    // the trigger fills the cell; plain cells keep the standard padding.
    padding: {
      cell: "px-3 py-2",
      trigger: "p-0",
    },
  },
});

// Per-axis types. `variant`/`pinned` are shared by head + cell — keep these unions in sync with
// both cvas above. `padding` is cell-only (from the cell cva). The `<Name>VariantProps` bundles
// stay PRIVATE — a part imports its own for `Props` (rule 10) and never re-exports it.
type TableCellVariantConfig = VariantProps<typeof tableCellVariants>;

/** The two table looks: `table` (row dividers only) and `spreadsheet` (full grid). */
export type TableVariant = "table" | "spreadsheet";

/** Which inline edge a header/cell pins to (or `none`) while the table scrolls sideways. */
export type TablePinned = "none" | "start" | "end";

/** A cell's inner spacing: `cell` pads the content; `trigger` drops it for a full-cell trigger. */
export type TableCellPadding = NonNullable<TableCellVariantConfig["padding"]>;

export type TableCellVariantProps = StrictVariantProps<typeof tableCellVariants>;
export type TableHeadVariantProps = StrictVariantProps<typeof tableHeadVariants>;

// The inline flex layout inside a plain cell: leading slot, growing content, trailing
// slot. Padding lives on the `<td>` (`TableCell`), not here.
export const tableCellLayoutVariants = cva(
  "flex items-center gap-1.5 [--node-size:var(--control-glyph-md)]",
);

// The growing text region of a cell; truncates instead of overflowing.
export const tableCellContentVariants = cva("min-w-0 flex-1 truncate");

const tableHeadTitleDefaultVariants = {
  visibility: "visible",
} as const;

// The label region inside a `TableHead`: truncates the column title, or visually hides it for
// icon/action columns that still need an accessible header.
export const tableHeadTitleVariants = cva("min-w-0 flex-1 truncate", {
  variants: {
    visibility: {
      visible: "",
      hidden: "sr-only",
    },
  },
  defaultVariants: tableHeadTitleDefaultVariants,
});

type TableHeadTitleVariantConfig = VariantProps<typeof tableHeadTitleVariants>;
export type TableHeadTitleVisibility = NonNullable<TableHeadTitleVariantConfig["visibility"]>;
export type TableHeadTitleVariantProps = StrictVariantProps<
  typeof tableHeadTitleVariants,
  keyof typeof tableHeadTitleDefaultVariants
>;

// The sort control inside a sortable `TableHead`: a button that wraps the title + the
// sort indicator. The chevron sits to the inline-end of the text (an "always").
export const tableHeadSortTriggerVariants = cva(
  cx(
    "-mx-1 inline-flex w-full items-center justify-between gap-1.5 rounded-sm px-1 [--node-size:var(--control-glyph-xs)]",
    "text-tertiary hover:text-secondary",
    "outline-none focus-visible:ring-2 focus-visible:ring-accent-strong focus-visible:ring-inset",
    "cursor-pointer",
  ),
);

// The sort chevron at the trailing edge of a sort control. Sizes its single glyph via
// the node-slot class and tints it; the caller passes the direction glyph.
export const tableHeadSortIndicatorVariants = cva(cx(nodeSlotClass, "text-icon-secondary"));

const tableCellTriggerDefaultVariants = {
  selected: false,
} as const;

// The full-cell trigger inside an editable/action cell (rendered as the styled outer of
// a Base UI Menu trigger). `layout` picks the editable (text + trailing chevron) or
// action (centered icon) layout; `selected` keeps the active editable cell tinted.
export const tableCellTriggerVariants = cva(
  cx(
    "group/cell-trigger flex h-[38px] w-full items-center outline-none [--node-size:var(--control-glyph-md)]",
    "cursor-pointer bg-layer-transparent hover:bg-layer-transparent-hover focus-visible:bg-layer-transparent-hover",
    "focus-visible:ring-2 focus-visible:ring-accent-strong focus-visible:ring-inset",
    "data-popup-open:bg-layer-transparent-active",
    "disabled:pointer-events-none disabled:cursor-not-allowed disabled:text-disabled",
  ),
  {
    variants: {
      layout: {
        editable: "justify-between gap-1.5 px-3 text-start",
        action: "justify-center px-3",
      },
      selected: {
        true: "bg-layer-transparent-selected",
        false: "",
      },
    },
    defaultVariants: tableCellTriggerDefaultVariants,
  },
);

type TableCellTriggerVariantConfig = VariantProps<typeof tableCellTriggerVariants>;
/** `editable` lays out a value + trailing chevron; `action` centers an icon. */
export type TableCellTriggerLayout = NonNullable<TableCellTriggerVariantConfig["layout"]>;
export type TableCellTriggerVariantProps = StrictVariantProps<
  typeof tableCellTriggerVariants,
  keyof typeof tableCellTriggerDefaultVariants
>;

// The truncating value text inside an editable cell trigger.
export const tableCellTriggerLabelVariants = cva("min-w-0 truncate");

// The trailing glyph slot inside a cell trigger (the editable chevron, the action
// ellipsis). Sizes its single child via the node-slot class and tints it, dimming when
// the trigger is disabled.
export const tableCellTriggerIndicatorVariants = cva(
  cx(nodeSlotClass, "text-icon-secondary group-disabled/cell-trigger:text-icon-disabled"),
);

import { ChevronDown, ChevronsUpDown, ChevronUp } from "lucide-react";
import * as React from "react";

import {
  TableHead as TableHeadElement,
  type TableHeadProps as TableHeadElementProps,
  TableHeadSortIndicator,
  TableHeadSortTrigger,
  TableHeadTitle,
} from "../../elements/table/index";
import { useTableVariant } from "./table-context";

/** Sort direction of a sortable `TableHead`. `none` shows the neutral affordance. */
export type TableHeadSort = "asc" | "desc" | "none";

const sortGlyph: Record<TableHeadSort, typeof ChevronsUpDown> = {
  asc: ChevronUp,
  desc: ChevronDown,
  none: ChevronsUpDown,
};

/** Only active directions expose `aria-sort` (APG); unsorted sortable headers omit the attribute. */
const ariaSort: Partial<Record<TableHeadSort, React.AriaAttributes["aria-sort"]>> = {
  asc: "ascending",
  desc: "descending",
};

export type TableHeadProps = Omit<TableHeadElementProps, "aria-sort" | "children" | "variant"> & {
  /** Header label. */
  label: string;
  /**
   * Visually hide the label while keeping it available to assistive tech.
   *
   * @default false
   */
  visuallyHidden?: boolean;
  /**
   * Enable sorting on this header. Renders a sort trigger when `onSort` is also provided. Sets
   * `aria-sort` for `asc` / `desc` only (omitted while unsorted).
   *
   * @default false
   */
  sortable?: boolean;
  /** Current sort state for a sortable header. @default "none" */
  sort?: TableHeadSort;
  /**
   * Click handler for the sort control; required (with `sortable`) for the header to be
   * interactive.
   */
  onSort?: () => void;
};

/** A ready-made header cell: a plain title, or (when sortable) a sort-cycling button with a chevron. */
export function TableHead({
  label,
  visuallyHidden = false,
  sortable = false,
  sort = "none",
  onSort,
  ...props
}: TableHeadProps) {
  const tableVariant = useTableVariant();
  const hasSortControl = sortable && onSort != null;
  const SortGlyph = sortGlyph[sort];
  const titleVisibility = visuallyHidden ? "hidden" : "visible";

  return (
    <TableHeadElement
      variant={tableVariant}
      aria-sort={hasSortControl ? ariaSort[sort] : undefined}
      {...props}
    >
      {hasSortControl ? (
        <TableHeadSortTrigger onClick={onSort}>
          <TableHeadTitle visibility={titleVisibility}>{label}</TableHeadTitle>
          <TableHeadSortIndicator>
            <SortGlyph />
          </TableHeadSortIndicator>
        </TableHeadSortTrigger>
      ) : (
        <TableHeadTitle visibility={titleVisibility}>{label}</TableHeadTitle>
      )}
    </TableHeadElement>
  );
}

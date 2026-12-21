import { ScrollArea as BaseScrollArea } from "@base-ui/react/scroll-area";

import { ScrollAreaCorner, ScrollAreaScrollbar, ScrollAreaThumb } from "../../elements/scroll-area";
import {
  Table as TableElement,
  type TableProps as TableElementProps,
  TableScrollArea,
  type TableVariant,
  TableScrollAreaViewport,
} from "../../elements/table";
import { TableVariantContext } from "./table-context";

export type TableProps = TableElementProps & {
  /** Layout (required). `table` draws row dividers only; `spreadsheet` draws a full grid. */
  variant: TableVariant;
};

/**
 * The ready-made table: the styled `<table>` wrapped in a rounded, hairline-bordered scroll frame,
 * sharing its layout `variant` with the cells/heads via context. The Base UI `ScrollArea` behavior
 * grafts onto the styled `TableScrollArea` frame + viewport (and the overlay scrollbars) via
 * `render`, behavior part outer.
 */
export function Table({ variant, ...props }: TableProps) {
  return (
    <TableVariantContext.Provider value={variant}>
      <BaseScrollArea.Root render={<TableScrollArea />}>
        <BaseScrollArea.Viewport render={<TableScrollAreaViewport />}>
          <TableElement {...props} />
        </BaseScrollArea.Viewport>
        <BaseScrollArea.Scrollbar orientation="vertical" render={<ScrollAreaScrollbar />}>
          <BaseScrollArea.Thumb render={<ScrollAreaThumb />} />
        </BaseScrollArea.Scrollbar>
        <BaseScrollArea.Scrollbar orientation="horizontal" render={<ScrollAreaScrollbar />}>
          <BaseScrollArea.Thumb render={<ScrollAreaThumb />} />
        </BaseScrollArea.Scrollbar>
        <BaseScrollArea.Corner render={<ScrollAreaCorner />} />
      </BaseScrollArea.Root>
    </TableVariantContext.Provider>
  );
}

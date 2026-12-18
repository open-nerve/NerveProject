import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";

import { type TableHeadVariantProps, tableHeadVariants } from "./variants";

export type TableHeadProps = Omit<useRender.ComponentProps<"th">, "className" | "style"> &
  TableHeadVariantProps;

/**
 * A header cell (`<th scope="col">`). Borders follow the `variant`. Holds a `TableHeadTitle` (or,
 * when sortable, a `TableHeadSortTrigger`).
 */
export function TableHead({ variant, pinned, render, ...props }: TableHeadProps) {
  const defaultProps: useRender.ElementProps<"th"> = {
    scope: "col",
    className: tableHeadVariants({ variant, pinned }),
  };
  return useRender({ defaultTagName: "th", render, props: mergeProps(defaultProps, props) });
}

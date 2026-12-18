import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";

import { dialogBodyVariants } from "./variants";

export type DialogBodyProps = Omit<useRender.ComponentProps<"div">, "className" | "style">;

/**
 * The scrollable main slot inside `DialogMain`. Grows to fill available space and scrolls
 * vertically when content exceeds the popup's max-height. Pass form fields, lists, or other slot
 * content — keep `DialogDescription` in `DialogHeading`.
 *
 * When the body can overflow, pass `tabIndex={0}` so the scroll region is keyboard-reachable (axe
 * `scrollable-region-focusable`).
 */
export function DialogBody({ render, ...props }: DialogBodyProps) {
  const defaultProps: useRender.ElementProps<"div"> = { className: dialogBodyVariants() };
  return useRender({ defaultTagName: "div", render, props: mergeProps(defaultProps, props) });
}

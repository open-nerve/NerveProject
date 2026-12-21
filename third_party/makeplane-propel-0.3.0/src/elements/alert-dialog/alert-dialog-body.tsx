import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";

import { alertDialogBodyVariants } from "./variants";

export type AlertDialogBodyProps = Omit<useRender.ComponentProps<"div">, "className" | "style">;

/**
 * The padded content region of the alert dialog popup. Stacks the header (icon + intro) and any
 * optional body content (form fields, extra copy) with a 16px gap. Caps height so tall content
 * scrolls while the actions footer stays pinned. `tabIndex={0}` by default so a keyboard user can
 * scroll a body with no other focusable content (WCAG 2.1.1).
 */
export function AlertDialogBody({ render, ...props }: AlertDialogBodyProps) {
  const defaultProps: useRender.ElementProps<"div"> = {
    tabIndex: 0,
    className: alertDialogBodyVariants(),
  };
  return useRender({ defaultTagName: "div", render, props: mergeProps(defaultProps, props) });
}

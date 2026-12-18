import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";

import { alertDialogActionsVariants } from "./variants";

export type AlertDialogActionsProps = Omit<useRender.ComponentProps<"div">, "className" | "style">;

/**
 * The footer row of action buttons. Draws a top border, pads to match the body gutter, and
 * right-aligns children with a 12px gap.
 */
export function AlertDialogActions({ render, ...props }: AlertDialogActionsProps) {
  const defaultProps: useRender.ElementProps<"div"> = { className: alertDialogActionsVariants() };
  return useRender({ defaultTagName: "div", render, props: mergeProps(defaultProps, props) });
}

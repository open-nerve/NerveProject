import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";

import { dialogActionsVariants } from "./variants";

export type DialogActionsProps = Omit<useRender.ComponentProps<"div">, "className" | "style">;

/**
 * The footer of the dialog popup. Top border separates it from `DialogMain`. Compose an optional
 * `DialogInfo` (flexes to the inline-start) followed by action buttons (ghost / secondary /
 * primary) with a 12 px gap.
 */
export function DialogActions({ render, ...props }: DialogActionsProps) {
  const defaultProps: useRender.ElementProps<"div"> = { className: dialogActionsVariants() };
  return useRender({ defaultTagName: "div", render, props: mergeProps(defaultProps, props) });
}

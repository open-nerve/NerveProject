import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";

import { collapsibleHeaderVariants } from "./variants";

export type CollapsibleHeaderProps = Omit<useRender.ComponentProps<"div">, "className" | "style">;

/**
 * The header row around the disclosure trigger. Holds the trigger (which packs the label cluster)
 * and an optional `CollapsibleTriggerTrailing` sibling at the inline-end. Layout-only — Base UI
 * Collapsible has no Header part, so this is not a behavior graft.
 */
export function CollapsibleHeader({ render, ...props }: CollapsibleHeaderProps) {
  const defaultProps: useRender.ElementProps<"div"> = {
    className: collapsibleHeaderVariants(),
  };
  return useRender({ defaultTagName: "div", render, props: mergeProps(defaultProps, props) });
}

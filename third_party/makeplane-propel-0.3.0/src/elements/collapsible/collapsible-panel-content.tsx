import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";

import { collapsiblePanelContentVariants } from "./variants";

export type CollapsiblePanelContentProps = Omit<
  useRender.ComponentProps<"div">,
  "className" | "style"
>;

/**
 * The padded inner content of a `CollapsiblePanel`: Figma inset (`px-3 pt-1.5 pb-3`) and body prose
 * (`text-body-xs-regular text-secondary`). Lives here rather than on the panel so height animation
 * measures cleanly and List consumers that mount rows directly in the panel do not inherit
 * Collapsible typography.
 */
export function CollapsiblePanelContent({ render, ...props }: CollapsiblePanelContentProps) {
  const defaultProps: useRender.ElementProps<"div"> = {
    className: collapsiblePanelContentVariants(),
  };
  return useRender({ defaultTagName: "div", render, props: mergeProps(defaultProps, props) });
}

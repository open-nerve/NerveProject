import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";

import { dialogMainVariants } from "./variants";

export type DialogMainProps = Omit<useRender.ComponentProps<"div">, "className" | "style">;

/**
 * The padded top section of the dialog popup: stacks optional `DialogProgression`, `DialogHeader` /
 * `DialogHeading`, and the scrollable `DialogBody`. Owns the equal 16 px gutters (Figma) and the
 * 680 px max height under the 740 px popup cap. Footer visibility comes from flex (`min-h-0` here,
 * `shrink-0` on `DialogActions`), not a reserved footer offset. The absolute close overlays the
 * top-end — it does not widen the end gutter.
 */
export function DialogMain({ render, ...props }: DialogMainProps) {
  const defaultProps: useRender.ElementProps<"div"> = { className: dialogMainVariants() };
  return useRender({ defaultTagName: "div", render, props: mergeProps(defaultProps, props) });
}

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";

import { pillButtonVariants, type PillButtonVariantProps } from "./variants";

export type { PillButtonEmphasis, PillSize } from "./variants";

export type PillButtonProps = Omit<useRender.ComponentProps<"button">, "className" | "style"> &
  PillButtonVariantProps;

/**
 * The pill-shaped button container: a styled `<button>` with no baked content. Compose a
 * `PillLabel` and optional leading/trailing `Icon` (or `Spinner` while busy) inside it.
 * Base-UI-agnostic — graft the Base UI `Button` behavior in `components` via `<BaseButton
 * render={<PillButton/>} />`.
 */
export function PillButton({ size, variant, render, ...props }: PillButtonProps) {
  const defaultProps: useRender.ElementProps<"button"> = {
    className: pillButtonVariants({ size, variant }),
    type: "button",
  };
  return useRender({ defaultTagName: "button", render, props: mergeProps(defaultProps, props) });
}

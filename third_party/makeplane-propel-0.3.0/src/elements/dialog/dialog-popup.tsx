import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";

import {
  type DialogPopupSize,
  type DialogPopupVariantProps,
  dialogPopupVariants,
} from "./variants";

export type { DialogPopupSize } from "./variants";

export type DialogPopupProps = Omit<useRender.ComponentProps<"div">, "className" | "style"> &
  Omit<DialogPopupVariantProps, "size"> & {
    /**
     * Dialog width: `md` (800 px) or `lg` (1000 px).
     *
     * @default "md"
     */
    size?: DialogPopupSize;
  };

/**
 * The centered card that holds the dialog content. Base-UI-agnostic — graft the dialog behavior in
 * `components` via `<BaseDialog.Popup render={<DialogPopup />} />`.
 *
 * Compose `DialogMain` + `DialogActions` inside, and pin dismiss in `DialogCloseGroup`.
 */
export function DialogPopup({ size, render, ...props }: DialogPopupProps) {
  const defaultProps: useRender.ElementProps<"div"> = {
    className: dialogPopupVariants({ size }),
  };
  return useRender({ defaultTagName: "div", render, props: mergeProps(defaultProps, props) });
}

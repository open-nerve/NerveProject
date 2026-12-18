import { Dialog as BaseDialog } from "@base-ui/react/dialog";

import {
  DialogPopup,
  type DialogPopupProps,
  type DialogPopupSize,
} from "../../elements/dialog/dialog-popup";
import { DialogViewport } from "../../elements/dialog/dialog-viewport";
import { Backdrop } from "../../internal/backdrop";

export type { DialogPopupSize };

export type DialogContentProps = Omit<DialogPopupProps, "render" | "size"> & {
  /**
   * Dialog width: `md` (800 px) or `lg` (1000 px).
   *
   * @default "md"
   */
  size?: DialogPopupSize;
};

/**
 * Convenience that composes the dialog overlay boilerplate — portal, shared `Backdrop`, centering
 * `DialogViewport`, and the centered `DialogPopup` — so a consumer only writes the trigger and the
 * popup body. Each Base UI behavior part grafts onto its styled element via `render`.
 */
export function DialogContent({ size, ...props }: DialogContentProps) {
  return (
    <BaseDialog.Portal>
      <BaseDialog.Backdrop render={<Backdrop />} />
      <BaseDialog.Viewport render={<DialogViewport />}>
        <BaseDialog.Popup {...props} render={<DialogPopup size={size} />} />
      </BaseDialog.Viewport>
    </BaseDialog.Portal>
  );
}

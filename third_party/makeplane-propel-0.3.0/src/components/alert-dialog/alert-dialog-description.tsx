import { AlertDialog as BaseAlertDialog } from "@base-ui/react/alert-dialog";

import { AlertDialogDescription as AlertDialogDescriptionElement } from "../../elements/alert-dialog/alert-dialog-description";

export type AlertDialogDescriptionProps = Omit<
  BaseAlertDialog.Description.Props,
  "className" | "style"
>;

/**
 * The supporting description for the alert dialog. Base UI links it to the popup via
 * `aria-describedby`; the styled `elements` description supplies the body-xs / tertiary look.
 */
export function AlertDialogDescription(props: AlertDialogDescriptionProps) {
  return <BaseAlertDialog.Description {...props} render={<AlertDialogDescriptionElement />} />;
}

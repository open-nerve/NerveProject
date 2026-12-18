import type * as React from "react";

import {
  AlertDialogIcon as AlertDialogIconElement,
  type AlertDialogIconProps as AlertDialogIconElementProps,
  type AlertDialogIconVariant,
} from "../../elements/alert-dialog/alert-dialog-icon";
import { SolidCircleCheck } from "../../internal/solid-icons/solid-circle-check";
import type { SolidIconProps } from "../../internal/solid-icons/solid-icon";
import { SolidInfo } from "../../internal/solid-icons/solid-info";
import { SolidTriangleAlert } from "../../internal/solid-icons/solid-triangle-alert";

export type { AlertDialogIconVariant } from "../../elements/alert-dialog/alert-dialog-icon";

type StatusGlyph = (props: SolidIconProps) => React.JSX.Element;

// Figma Alert Dialog Display icons use filled glyphs (node 208-1466). Lucide ships no filled
// status set, so we reuse the hand-authored solid assets toast already depends on. Danger and
// warning both use the triangle (Figma warning-triangle-filled / alert-triangle-filled).
const STATUS_ICON: Record<AlertDialogIconVariant, StatusGlyph> = {
  danger: SolidTriangleAlert,
  warning: SolidTriangleAlert,
  info: SolidInfo,
  success: SolidCircleCheck,
};

export type AlertDialogIconProps = Omit<AlertDialogIconElementProps, "children">;

/**
 * The leading intent badge above the title. Soft tinted surface + filled status glyph selected from
 * `variant` — callers never pass an icon (matches `ToastStatusIcon`). Decorative (`aria-hidden`) —
 * the title carries the accessible name.
 *
 * `variant` is required (`danger` | `warning` | `info` | `success`).
 */
export function AlertDialogIcon({ variant, ...props }: AlertDialogIconProps) {
  const Glyph = STATUS_ICON[variant];
  return (
    <AlertDialogIconElement variant={variant} {...props}>
      <Glyph />
    </AlertDialogIconElement>
  );
}

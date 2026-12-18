import { Toolbar as BaseToolbar } from "@base-ui/react/toolbar";
import * as React from "react";

import {
  ToolbarButton as ToolbarButtonElement,
  type ToolbarButtonProps as ToolbarButtonElementProps,
  type ToolbarSize,
} from "../../elements/toolbar";
import { ToolbarSizeContext } from "./toolbar-context";

export type ToolbarButtonProps = Omit<
  BaseToolbar.Button.Props,
  "children" | "className" | "style" | "render"
> & {
  /** Size override; defaults to the surrounding `Toolbar`'s size. */
  size?: ToolbarSize;
  /** Accessible name for the icon button. */
  "aria-label": string;
  /** Icon element rendered inside the toolbar button. */
  icon: React.ReactNode;
  /** Custom render for the underlying styled toolbar button. */
  render?: ToolbarButtonElementProps["render"];
};

/**
 * A toolbar action button: grafts Base UI's `Toolbar.Button` (roving-focus item) behavior onto the
 * styled `ToolbarButton`, taking its `size` from the surrounding `Toolbar` via context.
 */
export function ToolbarButton({ size, icon, render, ...props }: ToolbarButtonProps) {
  const toolbarSize = React.useContext(ToolbarSizeContext);
  return (
    <BaseToolbar.Button
      {...props}
      render={<ToolbarButtonElement size={size ?? toolbarSize} render={render} />}
    >
      {icon}
    </BaseToolbar.Button>
  );
}

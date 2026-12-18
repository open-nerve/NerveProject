import { Toggle } from "@base-ui/react/toggle";
import type { Toggle as BaseToggleTypes } from "@base-ui/react/toggle";
import { Toolbar as BaseToolbar } from "@base-ui/react/toolbar";
import * as React from "react";

import {
  ToolbarButton as ToolbarButtonElement,
  type ToolbarButtonProps as ToolbarButtonElementProps,
  type ToolbarSize,
} from "../../elements/toolbar";
import { ToolbarSizeContext } from "./toolbar-context";

export type ToolbarToggleProps<Value extends string = string> = Omit<
  BaseToggleTypes.Props<Value>,
  "children" | "className" | "style" | "render"
> & {
  /** Size override; defaults to the surrounding `Toolbar`'s size. */
  size?: ToolbarSize;
  /** Accessible name for the icon toggle. */
  "aria-label": string;
  /** Icon element rendered inside the toolbar toggle. */
  icon: React.ReactNode;
  /** Custom render for the underlying styled toolbar button. */
  render?: ToolbarButtonElementProps["render"];
};

/**
 * A two-state toolbar button for formatting toggles like bold or italic. Grafts Base UI's
 * `Toolbar.Button` (roving-focus item) and `Toggle` (pressed state) behaviors onto the styled
 * `ToolbarButton`, and takes its `size` from the surrounding `Toolbar` via context.
 */
export function ToolbarToggle<Value extends string = string>({
  render,
  size,
  icon,
  disabled,
  "aria-label": ariaLabel,
  ...toggleProps
}: ToolbarToggleProps<Value>) {
  const toolbarSize = React.useContext(ToolbarSizeContext);
  return (
    // `disabled` on `Toolbar.Button` so roving-focus metadata matches Button/MenuTrigger;
    // also on `Toggle` so pressed-state and ToggleGroup context stay in sync.
    <BaseToolbar.Button
      disabled={disabled}
      render={
        <Toggle
          {...toggleProps}
          disabled={disabled}
          render={
            <ToolbarButtonElement
              size={size ?? toolbarSize}
              aria-label={ariaLabel}
              render={render}
            />
          }
        />
      }
    >
      {icon}
    </BaseToolbar.Button>
  );
}

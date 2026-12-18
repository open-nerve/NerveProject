import { Toolbar as BaseToolbar } from "@base-ui/react/toolbar";
import * as React from "react";

import {
  ToolbarLink as ToolbarLinkElement,
  type ToolbarLinkProps as ToolbarLinkElementProps,
  type ToolbarSize,
} from "../../elements/toolbar";
import { ToolbarSizeContext } from "./toolbar-context";

export type ToolbarLinkProps = Omit<
  BaseToolbar.Link.Props,
  "children" | "className" | "style" | "render" | "aria-label"
> & {
  /** Size override; defaults to the surrounding `Toolbar`'s size. */
  size?: ToolbarSize;
  /** Accessible name for the icon link. */
  "aria-label": string;
  /** Icon element rendered inside the toolbar link. */
  icon: React.ReactNode;
  /** Custom render for the underlying styled toolbar link (e.g. a router `Link`). */
  render?: ToolbarLinkElementProps["render"];
};

/**
 * A toolbar item that navigates — Base UI's `Toolbar.Link` (`<a>` in the roving tab order) grafted
 * onto the toolbar item chrome. Pass an icon element, e.g. `<Icon icon={ExternalLink} />`. An
 * `aria-label` is required (icon-only).
 */
export function ToolbarLink({ size, icon, render, ...props }: ToolbarLinkProps) {
  const toolbarSize = React.useContext(ToolbarSizeContext);
  return (
    <BaseToolbar.Link
      {...props}
      render={<ToolbarLinkElement size={size ?? toolbarSize} render={render} />}
    >
      {icon}
    </BaseToolbar.Link>
  );
}

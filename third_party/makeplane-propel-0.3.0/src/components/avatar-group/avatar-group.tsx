import type * as React from "react";

import { type AvatarSize } from "../../elements/avatar";
import {
  AvatarGroup as AvatarGroupElement,
  type AvatarGroupProps as AvatarGroupElementProps,
} from "../../elements/avatar-group";
import { AvatarGroupContext } from "../avatar/avatar-group-context";
import { TooltipProvider } from "../tooltip/tooltip-provider";

// Figma's "Avatar Groups" component only defines three sizes (Small/Base/Large = 16/20/24px), so
// groups are limited to the matching sizes — narrower than a standalone Avatar's full scale.
export type AvatarGroupSize = Extract<AvatarSize, "2xs" | "xs" | "sm">;

export type AvatarGroupProps = AvatarGroupElementProps & {
  /** Shared size for every avatar in the group; an avatar's own `size` overrides it. */
  size: AvatarGroupSize;
  children?: React.ReactNode;
};

/**
 * The ready-made overlapping avatar stack: shares `size` with every `Avatar` inside via context (an
 * avatar's own `size` still wins), composed around the styled `elements/avatar-group` container.
 * Each `Avatar`'s own `border-subtle` is the single ring that separates them. A `TooltipProvider`
 * wraps the stack so member `tooltip`s share open/close timing when sweeping across faces.
 */
export function AvatarGroup({ size, ...props }: AvatarGroupProps) {
  return (
    <AvatarGroupContext.Provider value={size}>
      <TooltipProvider>
        <AvatarGroupElement {...props} />
      </TooltipProvider>
    </AvatarGroupContext.Provider>
  );
}

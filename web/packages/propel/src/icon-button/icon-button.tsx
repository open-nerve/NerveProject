/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import * as React from "react";
import { cn } from "@nerve/utils";
import { PlainButton } from "../button/plain-button";
import type { IconButtonProps } from "./helper";
import { iconButtonVariants } from "./helper";

const IconButton = React.forwardRef(function IconButton(
  props: IconButtonProps,
  ref: React.ForwardedRef<HTMLButtonElement>
) {
  const { variant = "primary", size = "base", className = "", icon: Icon, iconClassName = "", ...rest } = props;

  return (
    <PlainButton ref={ref} className={cn(iconButtonVariants({ variant, size }), className)} {...rest}>
      <Icon
        className={cn(
          {
            "size-3.5": size === "sm",
            "size-4": size === "base" || size === "lg",
            "size-5": size === "xl",
          },
          iconClassName
        )}
      />
    </PlainButton>
  );
});

IconButton.displayName = "nerve-ui-icon-button";

export { IconButton };

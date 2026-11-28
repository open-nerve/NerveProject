/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React from "react";
// helpers
import { cn } from "@nerve/utils";

type Props = {
  children: React.ReactNode;
  isMenuActive?: boolean;
};

export function FavoriteItemWrapper(props: Props) {
  const { children, isMenuActive = false } = props;
  return (
    <div
      className={cn(
        "group/project-item relative flex w-full items-center rounded-md px-2 py-1.5 text-primary hover:bg-layer-transparent-hover",
        {
          "bg-surface-2": isMenuActive,
        }
      )}
    >
      {children}
    </div>
  );
}

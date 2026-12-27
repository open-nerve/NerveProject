/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ReactNode } from "react";
// helpers
import { cn } from "@nerve/utils";

type Props = {
  className?: string;
  children: ReactNode;
};

/** What a page shows under its header, which scrolls by itself, the header staying. */
export function PageScrollArea({ className, children }: Props) {
  return (
    <div className="h-full w-full overflow-hidden">
      <div className={cn("relative h-full w-full overflow-x-hidden overflow-y-scroll", className)}>{children}</div>
    </div>
  );
}

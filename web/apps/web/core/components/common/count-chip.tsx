/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ComponentPropsWithRef } from "react";
import { cn } from "@nerve/utils";

type TCountChip = Omit<ComponentPropsWithRef<"div">, "children"> & {
  count: string | number;
};

/** What a wrapper gives it is its element's: a tooltip opens by the handlers and the ref it gives. */
export function CountChip({ count, className, ...wrapper }: TCountChip) {
  return (
    <div
      {...wrapper}
      className={cn(
        "relative flex flex-shrink-0 items-center justify-center rounded-xl bg-accent-primary/20 px-2.5 py-0.5 text-caption-sm-semibold text-accent-primary",
        className
      )}
    >
      {count}
    </div>
  );
}

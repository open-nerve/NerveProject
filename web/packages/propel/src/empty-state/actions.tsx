/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// local imports
import { Button } from "../button/button";
import type { TButtonSize } from "../button/helper";
import type { BaseEmptyStateCommonProps } from "./types";

type Props = Pick<BaseEmptyStateCommonProps, "actions"> & { size: TButtonSize };

/** What an empty state offers to do, a button each. */
export function EmptyStateActions({ actions, size }: Props) {
  if (!actions?.length) return null;
  return (
    <div className="flex flex-col gap-4 sm:flex-row">
      {actions.map(({ label, variant, ...rest }, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- its words change while it works: by them it were another
        <Button key={index} variant={variant} size={size} {...rest}>
          {label}
        </Button>
      ))}
    </div>
  );
}

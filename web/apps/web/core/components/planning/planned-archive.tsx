/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ComponentProps, ReactNode } from "react";
// nerve imports
import { EmptyStateDetailed } from "@nerve/propel/empty-state";
// components
import { ReadFailure } from "@/components/common/read-failure";
import { CycleModuleListLayoutLoader } from "@/components/ui/loader/cycle-module-list-loader";

type Props = {
  /** The read of the project's archive: why nerve could not give it, and how it is asked again. */
  read: { error?: unknown; mutate: () => Promise<unknown> };
  /** The archive as the store has it, none before nerve's first answer. */
  ids: readonly string[] | undefined;
  /** The filters applied to it, where there are any. */
  appliedFilters?: ReactNode;
  /** What says that the project has none archived yet. */
  empty: Pick<ComponentProps<typeof EmptyStateDetailed>, "assetKey" | "title" | "description">;
  /** The cycles or the modules. */
  children: ReactNode;
};

/**
 * A project's archive of cycles or of modules as it is read (P5a spec 2.2, R11; P6a spec 2.3, R3): it waits for nerve's
 * first answer, says why nerve could not give it, with a retry, or that the project has none yet; else the filters
 * applied and what is archived.
 */
export function PlannedArchive({ read, ids, appliedFilters, empty, children }: Props) {
  if (read.error !== undefined) return <ReadFailure error={read.error} onRetry={() => void read.mutate()} />;

  if (ids === undefined) return <CycleModuleListLayoutLoader />;

  return (
    <>
      {appliedFilters && <div className="border-b border-subtle px-5 py-3">{appliedFilters}</div>}
      {ids.length === 0 ? (
        <div className="h-full place-items-center">
          <EmptyStateDetailed {...empty} />
        </div>
      ) : (
        <div className="relative h-full w-full overflow-auto">{children}</div>
      )}
    </>
  );
}

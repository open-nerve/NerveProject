/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ReactNode } from "react";
import { observer } from "mobx-react";
// nerve imports
import { Spinner } from "@nerve/ui";
// hooks
import { useIssuesStore } from "@/hooks/use-issue-layout-store";

/**
 * What a page of work items scrolls its layout in, by the store type around it: busy as the list it shows is read
 * again, its rows staying in use, which a spinner in the corner says too. What there is to see of a first read the
 * layout draws itself (IssueLayoutHOC).
 */
export const IssueListFrame = observer(function IssueListFrame({ children }: { children: ReactNode }) {
  const { issues } = useIssuesStore();
  const reading = issues.getIssueLoader() === "mutation";
  return (
    <div aria-busy={reading} className="relative h-full w-full overflow-auto bg-surface-1">
      {reading && (
        <div className="shadow-sm fixed top-[70px] right-[20px] z-20 flex h-[40px] w-[40px] items-center justify-center rounded-sm bg-layer-1">
          <Spinner className="h-4 w-4" />
        </div>
      )}
      {children}
    </div>
  );
});

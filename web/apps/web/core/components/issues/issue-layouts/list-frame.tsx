/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ReactNode } from "react";
import { observer } from "mobx-react";
// nerve imports
import { Spinner } from "@nerve/ui";
// hooks
import { useIssuesStore } from "@/hooks/use-issue-layout-store";

/**
 * What a page of work items scrolls its layout in, by the store type around it: busy as the list it shows is read
 * again, its rows staying in use, which a spinner says too, in the list's own corner however far that is scrolled. What
 * there is to see of a first read, or of a next page, the layout draws itself (IssueLayoutHOC).
 */
export const IssueListFrame = observer(function IssueListFrame({ children }: { children: ReactNode }) {
  const { issues } = useIssuesStore();
  const reading = issues.getIssueLoader() === "mutation";
  return (
    <div aria-busy={reading} className="relative h-full w-full overflow-auto bg-surface-1">
      {reading && (
        // Of no height, so that the rows stay where they are, and what is under the spinner takes the presses.
        <div className="pointer-events-none sticky top-0 left-0 z-20 h-0 w-full">
          <div className="shadow-sm absolute top-2 right-5 flex h-[40px] w-[40px] items-center justify-center rounded-sm bg-layer-1">
            <Spinner className="h-4 w-4" />
          </div>
        </div>
      )}
      {children}
    </div>
  );
});

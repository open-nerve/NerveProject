/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ReactNode } from "react";
import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { cn } from "@nerve/utils";
// hooks
import { useIssuesStore } from "@/hooks/use-issue-layout-store";

/**
 * What a page of work items scrolls its layout in, by the store type around it. A line along its top says that the list
 * it shows is read again, however far it is scrolled, its rows staying in use: it is never marked as busy (aria-busy),
 * which has a screen reader such as JAWS leave out all that it holds. What there is to see of a first read, or of a next
 * page, the layout draws itself (IssueLayoutHOC).
 */
export const IssueListFrame = observer(function IssueListFrame({ children }: { children: ReactNode }) {
  const { issues } = useIssuesStore();
  const reading = issues.getIssueLoader() === "mutation";
  return (
    <div className="relative h-full w-full overflow-auto bg-surface-1">
      {reading && <ReadingLine />}
      {children}
    </div>
  );
});

/**
 * A piece of it goes to and fro; where the system asks for less motion, the whole of it stays still. It is out of sight
 * for the first half second: most reads are over by then, and it would only flicker. Its margin takes back its height,
 * so that the rows stay where they are, and what is under it takes the presses.
 */
function ReadingLine() {
  const { t } = useTranslation();
  return (
    <div
      role="progressbar"
      aria-label={t("common.loading")}
      className="pointer-events-none sticky top-0 left-0 z-20 -mb-0.5 h-0.5 w-full overflow-hidden"
    >
      <div
        className={cn(
          "absolute inset-y-0 bg-accent-primary [animation-delay:500ms]!",
          "motion-safe:-start-1/3 motion-safe:w-1/3 motion-safe:animate-progress-indeterminate",
          "motion-reduce:inset-x-0 motion-reduce:animate-fade-in motion-reduce:opacity-0"
        )}
      />
    </div>
  );
}

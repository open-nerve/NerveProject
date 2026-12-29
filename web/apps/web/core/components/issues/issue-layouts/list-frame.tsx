/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ReactNode } from "react";
import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { cn } from "@nerve/utils";
// components
import { ReadGate } from "@/components/common/read-gate";
// hooks
import { useIssuesStore } from "@/hooks/use-issue-layout-store";
import { listReads } from "@/hooks/use-issue-list-refresh";
import { useShellReads } from "@/hooks/use-shell-reads";
// lib
import { failureOf, type PageRead } from "@/lib/page-read";

type Props = {
  /** The page's own reads besides the list's: its preferences', the labels' its filters offer. */
  reads?: readonly PageRead[];
  children: ReactNode;
};

/**
 * What a page of work items scrolls its layout in, by the store type around it. It is shown by all that the page reads
 * (ReadGate): its list, but while that has no rows, or is refused, which the layout says in their place
 * (IssueLayoutHOC), as it is the layout that has the list read and must stay for that; its own other reads (reads); and
 * those of the shell's directories around it (useShellReads), whose members, states, labels, cycles and modules its
 * rows name and its filters offer. As one fails, the list stays as it was, or lacks what the read was to give, under
 * the one line that says so, which stands above what scrolls; as nerve refuses one, the list goes. A line along its top
 * says that the list it shows is read again, however far it is scrolled, its rows staying in use: it is never marked as
 * busy (aria-busy), which has a screen reader such as JAWS leave out all that it holds. What there is to see of a next
 * page, the layout draws itself. It is marked (data-issue-list) for what in it goes as it is pressed, whose focus it is
 * given (NoMatchEmptyState).
 */
export const IssueListFrame = observer(function IssueListFrame({ reads = [], children }: Props) {
  const { issues } = useIssuesStore();
  const list = listReads(issues.currentList);
  const own = issues.total === undefined || failureOf(list)?.denied ? [] : list;
  const reading = issues.getIssueLoader() === "mutation";
  return (
    <ReadGate reads={[...own, ...reads, ...Object.values(useShellReads())]} held={children}>
      {(layout) => (
        <div
          data-issue-list
          className={cn(
            "relative h-full w-full overflow-auto bg-surface-1 outline-none",
            // the layout would cover an outline of its own
            "focus-visible:after:pointer-events-none focus-visible:after:absolute focus-visible:after:inset-0 focus-visible:after:z-20 focus-visible:after:border focus-visible:after:border-accent-strong"
          )}
        >
          {reading && <ReadingLine />}
          {layout}
        </div>
      )}
    </ReadGate>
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

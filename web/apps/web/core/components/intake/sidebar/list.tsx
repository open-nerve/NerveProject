/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useCallback, useRef, useState } from "react";
import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { EmptyStateDetailed } from "@nerve/propel/empty-state";
import { Loader } from "@nerve/ui";
// components
import { FirstRead, ReadGate } from "@/components/common/read-gate";
import { IntakeSidebarLoader } from "@/components/ui/loader/layouts/project-intake/intake-sidebar-loader";
// hooks
import { useIntake } from "@/hooks/store/use-intake";
import { useIntersectionObserver } from "@/hooks/use-intersection-observer";
// lib
import { toFirstNew } from "@/lib/focus";
import { followInSession } from "@/lib/in-session";
import { customized } from "@/lib/intake/filters";
// local imports
import { useIntakePageState } from "../page-state";
import type { IntakeList as IntakeListRead } from "../use-intake-list";
import { IntakeListItem } from "./list-item";

/**
 * The empty state of each tab, and of filters of the tab's own that select no work item: its picture, and its title's
 * and its description's keys, each whole (tools/i18n-keys.mjs reads them).
 */
const EMPTY = {
  open: {
    asset: "inbox",
    title: "project_empty_state.intake_sidebar.title",
    description: "project_empty_state.intake_sidebar.description",
  },
  closed: {
    asset: "inbox",
    title: "project_empty_state.intake_closed.title",
    description: "project_empty_state.intake_closed.description",
  },
  filtered: {
    asset: "search",
    title: "common_empty_state.search.title",
    description: "common_empty_state.search.description",
  },
} as const;

type Props = {
  workspaceSlug: string;
  projectId: string;
  /** The list of the tab shown, and its read (useIntakeList). */
  list: IntakeListRead;
  /** The work item the page shows. */
  selectedId: string | undefined;
  /** The user pressed a row. */
  onOpen: () => void;
};

/**
 * The list of the intake page's tab (P5a spec 2.5, 2.7, R6): the project's work items its filters select, as nerve
 * gives them 50 at a time. Until nerve answers, a wait (IntakeSidebarLoader); why nerve could not read it, with a retry
 * (ReadGate: never a wait that does not end, and never in place of the rows held); with no work item, the tab's own
 * empty state, or that none matches filters of the tab's own; else a row for each (IntakeListItem). As its end comes
 * into view, it reads the next page by nerve's cursor, while nerve gives one and no read of it is out (fetchMore, which
 * adds the page only if the list still ends there); why nerve could not, there with a retry (FirstRead), and it reads
 * again too as the end comes back into view. A page of no rows with a cursor reads on, its end in view still.
 */
export const IntakeList = observer(function IntakeList(props: Props) {
  const { workspaceSlug, projectId, list, selectedId, onOpen } = props;
  const { t } = useTranslation();
  const { filters } = useIntakePageState();
  const { fetchMore } = useIntake();
  const container = useRef<HTMLDivElement>(null);
  const [end, setEnd] = useState<HTMLDivElement | null>(null);
  // the list as it was when the read of its next page that is out was sent: one at a time
  const reading = useRef<typeof list.page>(undefined);
  // why the read of the page after it failed, said until a page comes
  const [failure, setFailure] = useState<{ page: typeof list.page; error: unknown }>();
  const { page, read } = list;
  const cursor = page?.next_cursor;
  // Another for each list, one that ends where it did too: the end of a list read again may have been in view all along,
  // and the browser says so only once it is asked anew (useIntersectionObserver).
  const readMore = useCallback(async () => {
    if (!page?.next_cursor || reading.current === page) return;
    reading.current = page;
    return followInSession(() => fetchMore(projectId, filters), {
      failed: (error) => setFailure({ page, error }),
    }).finally(() => {
      if (reading.current === page) reading.current = undefined;
    });
  }, [page, fetchMore, projectId, filters]);
  useIntersectionObserver(container, end, readMore, "20%");
  const toNewRow = toFirstNew(() => container.current?.querySelectorAll("li"), "a");

  const empty = EMPTY[customized(filters) ? "filtered" : filters.tab];
  return (
    <ReadGate reads={[read]} held={page} loader={<IntakeSidebarLoader />}>
      {(held) =>
        held.data.length === 0 && !cursor ? (
          <div className="flex h-full w-full items-center justify-center">
            <EmptyStateDetailed
              assetKey={empty.asset}
              title={t(empty.title)}
              description={t(empty.description)}
              assetClassName="size-20"
              rootClassName="px-page-x"
            />
          </div>
        ) : (
          <div
            ref={container}
            className="vertical-scrollbar scrollbar-md h-full w-full overflow-hidden overflow-y-auto"
          >
            <ul>
              {held.data.map((row) => (
                <li key={row.id}>
                  <IntakeListItem
                    workspaceSlug={workspaceSlug}
                    projectId={projectId}
                    row={row}
                    selected={row.id === selectedId}
                    onOpen={onOpen}
                  />
                </li>
              ))}
            </ul>
            <div ref={setEnd} className={cursor ? "px-2 py-4" : undefined}>
              {cursor &&
                (failure?.page === held ? (
                  <FirstRead reads={[{ error: failure.error, mutate: readMore }]} onward={toNewRow} />
                ) : (
                  <Loader className="mx-auto w-full space-y-4">
                    <Loader.Item height="64px" width="w-100" />
                    <Loader.Item height="64px" width="w-100" />
                  </Loader>
                ))}
            </div>
          </div>
        )
      }
    </ReadGate>
  );
});

/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useId, useState } from "react";
import { observer } from "mobx-react";
import { range } from "lodash-es";
// nerve imports
import type { RecentVisit } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { EmptyStateCompact } from "@nerve/propel/empty-state";
import type { CompactAssetType } from "@nerve/propel/empty-state";
import { Loader } from "@nerve/ui";
// services
import type { RecentVisitsFilter } from "@/services/recent-visits/recent-visits.service";
// local imports
import { ArchivedProjectStates } from "./archived-project-states";
import { RecentsFilters } from "./filters";
import { HomePeek } from "./home-peek";
import { RecentIssueRow } from "./issue-row";
import { RecentProjectRow } from "./project-row";
import { useArchivedMemberProjects } from "./use-archived-member-projects";
import { useRecentsRead } from "./use-recents-read";

/** What an empty list says, by the filter, and its picture. */
const EMPTY: Record<RecentVisitsFilter, { asset: CompactAssetType; i18n_key: string }> = {
  all: { asset: "work-item", i18n_key: "home.recents.empty.default" },
  issue: { asset: "work-item", i18n_key: "home.recents.empty.issue" },
  project: { asset: "project", i18n_key: "home.recents.empty.project" },
};

/**
 * The home's Recents (M7/P7 spec 2.9, R13): the caller's latest visits in the route's workspace, every role's, of the
 * filter chosen in this visit (All, Work items, Projects), read at every mount (useRecentsRead). Its title is an h3 (the
 * greeting is the page's one h2) that names its region. A list held is drawn, a work item's visit and a project's each
 * its row, in nerve's order, while a read again is out and after it failed too (re-98 m3); an empty one says the
 * filter's own words. Nothing held: a skeleton while the read is out; why it failed, with a retry, once refused. It hosts
 * the home's peek, which a work item's row opens (spec 2.10) and whose closing has the list read again, and the reads of the states of the archived projects of
 * its rows the caller is a member of (useArchivedMemberProjects, ArchivedProjectStates; M8 P5 spec §2.9).
 */
export const RecentsWidget = observer(function RecentsWidget() {
  // states
  const [filter, setFilter] = useState<RecentVisitsFilter>("all");
  // hooks
  const read = useRecentsRead(filter);
  const archived = useArchivedMemberProjects(read?.workspace.slug, read?.visits);
  const { t } = useTranslation();
  const titleId = useId();

  if (!read) return null;
  const { workspace, visits, error, retry } = read;
  const title = t("home.recents.title");

  return (
    <section aria-labelledby={titleId} className="flex flex-col">
      <div className="mb-2 flex items-center justify-between">
        <h3 id={titleId} className="text-14 font-semibold text-tertiary">
          {title}
        </h3>
        <RecentsFilters title={title} filter={filter} onChange={setFilter} />
      </div>
      {visits ? (
        visits.length > 0 ? (
          <ul className="flex flex-col">
            {visits.map((visit) => (
              <li key={visit.id}>
                <RecentRow workspaceSlug={workspace.slug} visit={visit} />
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex w-full items-center justify-center rounded-lg bg-layer-1 py-10">
            <EmptyStateCompact
              assetKey={EMPTY[filter].asset}
              assetClassName="size-20"
              title={t(EMPTY[filter].i18n_key)}
            />
          </div>
        )
      ) : error !== undefined ? (
        <div className="flex items-center justify-between gap-2 rounded-lg bg-layer-1 px-4 py-3 text-13 text-placeholder">
          <span role="alert">{t("home.recents.failed")}</span>
          <button type="button" className="font-medium text-accent-primary hover:underline" onClick={retry}>
            {t("common.retry")}
          </button>
        </div>
      ) : (
        <RecentsLoader />
      )}
      <HomePeek workspaceSlug={workspace.slug} onClosed={retry} />
      {archived.map((projectId) => (
        <ArchivedProjectStates key={projectId} projectId={projectId} />
      ))}
    </section>
  );
});

/** A visit's row: a work item's, or a project's. */
function RecentRow({ workspaceSlug, visit }: { workspaceSlug: string; visit: RecentVisit }) {
  return visit.issue ? (
    <RecentIssueRow workspaceSlug={workspaceSlug} visit={visit} issue={visit.issue} />
  ) : (
    <RecentProjectRow workspaceSlug={workspaceSlug} visit={visit} />
  );
}

/** The rows' skeleton, while nothing is held. */
function RecentsLoader() {
  return (
    <Loader className="space-y-6 rounded-xl px-2 py-3">
      {range(5).map((index) => (
        <div key={index} className="flex items-start gap-3.5">
          <div className="flex-shrink-0">
            <Loader.Item height="32px" width="32px" />
          </div>
          <div className="my-auto w-full flex-shrink-0 space-y-3">
            <Loader.Item height="15px" width="70%" />
          </div>
        </div>
      ))}
    </Loader>
  );
}

/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
import { projectMatches } from "@nerve/utils";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useIssueSearch } from "@/hooks/use-issue-search";
import { failureOf } from "@/lib/page-read";
import { useSessionSWR } from "@/lib/use-session-swr";
import type { TPowerKContext } from "@/lib/power-k/types";
import { PowerKReadFailure } from "../../menus/read-failure";
import { PowerKModalNoSearchResultsCommand } from "./no-results-command";
import { PowerKModalSearchResults } from "./search-results";
import { usePlanningSearch } from "./use-planning-search";
import { useViewSearch } from "./use-view-search";

type Props = {
  context: TPowerKContext;
  isWorkspaceLevel: boolean;
  searchTerm: string;
  updateSearchTerm: (value: string) => void;
  isOpen: boolean;
};

export const PowerKModalSearchMenu = observer(function PowerKModalSearchMenu(props: Props) {
  const { context, isWorkspaceLevel, searchTerm, updateSearchTerm, isOpen } = props;
  const { rootIssueStore: root } = useIssueDetail();
  const { t } = useTranslation();
  const { workspaceSlug, projectId } = context.params;
  const workspace = root.rootStore.workspaceRoot.getWorkspaceBySlug(workspaceSlug ?? "");
  const directory = root.rootStore.projectRoot.project;
  const open = root.active && isOpen && !!workspace;
  const searching = open && !context.activeCommand && searchTerm.trim().length > 0;
  const catalog = useSessionSWR(open && workspace ? ["PROJECTS", workspace.id, workspace.slug] : null, (id, slug) =>
    directory.fetchProjects({ id, slug })
  );
  const search = useIssueSearch(
    root,
    workspaceSlug,
    { q: searchTerm, ...(!isWorkspaceLevel && projectId ? { project_id: projectId } : {}) },
    searching
  );
  const needle = searchTerm.toLowerCase();
  // the cycles and modules of the search's project, at a project's scope alone (P7c spec 2.4)
  const planning = usePlanningSearch(
    root.rootStore,
    workspaceSlug,
    isWorkspaceLevel ? undefined : projectId,
    needle,
    open
  );
  // the views of the search's project, at a project's scope alone (P6a spec 2.8)
  const views = useViewSearch(root.rootStore, workspaceSlug, isWorkspaceLevel ? undefined : projectId, needle, open);
  if (!searching || !workspace) return null;

  const projects = directory.knownProjectIds(workspace.id).flatMap((id) => {
    const project = directory.getProjectById(id);
    return project &&
      project.workspace_id === workspace.id &&
      !project.archived_at &&
      (isWorkspaceLevel || !projectId || id === projectId) &&
      projectMatches(project, searchTerm)
      ? [project]
      : [];
  });
  const issues = search.ids.flatMap((id) => {
    const issue = root.issues.getIssueById(id);
    const project = issue ? directory.getProjectById(issue.project_id) : undefined;
    return issue && project && project.workspace_id === workspace.id ? [{ issue, project }] : [];
  });
  const incomplete = issues.length !== search.ids.length;
  const searchAgain = async () => search.retry();
  const failure = failureOf([
    { error: search.error, mutate: searchAgain },
    catalog,
    { error: incomplete ? new Error("Search directory is unavailable") : undefined, mutate: searchAgain },
  ]);
  if (failure) return <PowerKReadFailure failure={failure} />;
  if (search.loading || catalog.data === undefined)
    return (
      <div role="status" className="p-4 text-13 text-secondary">
        {t("common.loading")}
      </div>
    );

  return (
    <>
      {issues.length + projects.length + planning.cycles.length + planning.modules.length + views.length === 0 && (
        <PowerKModalNoSearchResultsCommand updateSearchTerm={updateSearchTerm} />
      )}
      <PowerKModalSearchResults
        workspaceSlug={workspace.slug}
        issues={issues}
        projects={projects}
        cycles={planning.cycles}
        modules={planning.modules}
        views={views}
        closePalette={context.closePalette}
      />
    </>
  );
});

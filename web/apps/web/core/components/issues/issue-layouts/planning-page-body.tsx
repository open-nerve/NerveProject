/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { useEffect, type ReactNode } from "react";
import { observer } from "mobx-react";
import { useNavigate } from "react-router";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { Loader } from "@nerve/ui";
import { cn } from "@nerve/utils";
// components
import { PageWithPanel } from "@/components/common/page-with-panel";
import { ReadGate } from "@/components/common/read-gate";
import { PageHead } from "@/components/core/page-title";
import { NotFoundState } from "@/components/empty-state/not-found-state";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
import { useProject } from "@/hooks/store/use-project";
import { useShellReads } from "@/hooks/use-shell-reads";
// lib
import { problemCode } from "@/lib/api-error";
import { focusIfStranded } from "@/lib/focus";
import type { PageRead } from "@/lib/page-read";
// local imports
import type { PlanningPageChrome } from "./planning-page-chrome";
import { usePlanningSidebar } from "./use-planning-sidebar";

type Props = {
  chrome: PlanningPageChrome;
  workspaceSlug: string;
  projectId: string;
  /** The page's cycle or module, of the route's project; none before nerve has given it, or where it has none. */
  entity: { name: string } | undefined;
  /** What the page reads, its cycle or module first. */
  reads: readonly [PageRead, ...PageRead[]];
  /** The page's progress, which its sidebar shows. */
  sidebar: (close: () => void) => ReactNode;
  /** The page's work items. */
  children: ReactNode;
};

/**
 * What a cycle's or a module's page shows of what it reads: that nerve finds no such one in the project (deleted, or
 * never there), with the way back to its list; else its work items, and its progress sidebar on their right while it is
 * open, made of all its reads (ReadGate).
 */
export const PlanningPageBody = observer(function PlanningPageBody(props: Props) {
  const { chrome, workspaceSlug, projectId, entity, reads, sidebar, children } = props;
  const { domain, notFound, sidebar: shape } = chrome;
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { getProjectById } = useProject();
  const { isOpen, toggle } = usePlanningSidebar(chrome);
  const { toggleNarrowPanel } = useAppTheme();
  // a page that came with its sidebar open has nothing that opened it, for PageWithPanel to give the focus back to
  const close = () => {
    toggle();
    focusIfStranded("[data-panel-toggle]");
  };
  // what lies over this page on a narrow window goes with it
  useEffect(() => () => toggleNarrowPanel(false), [toggleNarrowPanel]);
  // The project's list, which its wrapper reads too: the line over the page's work items says that it could not be read
  // again (IssueListFrame), not this page's as well. Both are SWR's of one key, whose error is one object; were it not,
  // two lines would say it.
  const shell = new Set(Object.values(useShellReads()).map((read) => read.error));
  const said = reads.filter((read) => read.data === undefined || !shell.has(read.error));

  // nerve has no such one: it said so, it deleted it since, or it gave one of another project
  if (
    reads.some((read) => problemCode(read.error) === notFound.code) ||
    (entity === undefined && reads[0].data !== undefined)
  )
    return (
      <NotFoundState
        image={notFound.image}
        title={t(notFound.title)}
        description={t(notFound.description)}
        primaryButton={{
          text: t(notFound.action),
          onClick: () => navigate(`/${workspaceSlug}/projects/${projectId}/${domain}`),
        }}
      />
    );

  const project = getProjectById(projectId);
  return (
    <div className="flex h-full w-full flex-col">
      <ReadGate
        whole
        reads={said}
        held={entity}
        loader={
          <Loader className="flex h-full flex-col items-end p-5">
            <Loader.Item height="30px" width={shape.width} />
            <Loader.Item height="15px" width={shape.width} />
          </Loader>
        }
      >
        {({ name }) => (
          <>
            <PageHead title={project ? `${project.name} - ${name}` : undefined} />
            <div className="min-h-0 w-full flex-1">
              <PageWithPanel
                panel={isOpen && sidebar(close)}
                label={name}
                close={close}
                className={cn(
                  "vertical-scrollbar absolute right-0 z-13 scrollbar-sm flex h-full flex-shrink-0 flex-col gap-3.5 overflow-y-auto border-l border-subtle bg-surface-1 shadow-raised-200 duration-300",
                  shape.className
                )}
              >
                {children}
              </PageWithPanel>
            </div>
          </>
        )}
      </ReadGate>
    </div>
  );
});

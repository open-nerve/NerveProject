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
import { ReadFailure } from "@/components/common/read-failure";
import { PageHead } from "@/components/core/page-title";
import { NotFoundState } from "@/components/empty-state/not-found-state";
// hooks
import { useAppTheme } from "@/hooks/store/use-app-theme";
import { useProject } from "@/hooks/store/use-project";
// lib
import { problemCode } from "@/lib/api-error";
// local imports
import type { PlanningPageChrome } from "./planning-page-chrome";
import { usePlanningSidebar } from "./use-planning-sidebar";

type Read = { data?: unknown; error?: unknown; mutate: () => Promise<unknown> };

type Props = {
  chrome: PlanningPageChrome;
  workspaceSlug: string;
  projectId: string;
  /** The page's cycle or module, of the route's project; none before nerve has given it, or where it has none. */
  entity: { name: string } | undefined;
  /** What the page reads, its cycle or module first. */
  reads: readonly [Read, ...Read[]];
  /** The page's progress, which its sidebar shows. */
  sidebar: (close: () => void) => ReactNode;
  /** The page's work items. */
  children: ReactNode;
};

/**
 * What a cycle's or a module's page shows of what it reads: that nerve finds no such one in the project (deleted, or
 * never there), with the way back to its list; why nerve could not read one of them, with a retry; that nerve's first
 * answer is out; else its work items, and its progress sidebar on their right while it is open.
 */
export const PlanningPageBody = observer(function PlanningPageBody(props: Props) {
  const { chrome, workspaceSlug, projectId, entity, reads, sidebar, children } = props;
  const { domain, notFound, sidebar: shape } = chrome;
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { getProjectById } = useProject();
  const { isOpen, toggle } = usePlanningSidebar(chrome);
  const { toggleNarrowPanel } = useAppTheme();
  // what lies over this page on a narrow window goes with it
  useEffect(() => () => toggleNarrowPanel(false), [toggleNarrowPanel]);

  const failed = reads.filter((read) => read.error !== undefined);
  // nerve has no such one: it said so, it deleted it since, or it gave one of another project
  if (
    failed.some((read) => problemCode(read.error) === notFound.code) ||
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

  if (failed.length > 0)
    return <ReadFailure error={failed[0]?.error} onRetry={() => failed.forEach((read) => void read.mutate())} />;

  if (entity === undefined)
    return (
      <Loader className="flex h-full flex-col items-end p-5">
        <Loader.Item height="30px" width={shape.width} />
        <Loader.Item height="15px" width={shape.width} />
      </Loader>
    );

  const project = getProjectById(projectId);
  return (
    <>
      <PageHead title={project ? `${project.name} - ${entity.name}` : undefined} />
      <PageWithPanel
        panel={isOpen && sidebar(toggle)}
        label={entity.name}
        close={toggle}
        className={cn(
          "vertical-scrollbar absolute right-0 z-13 scrollbar-sm flex h-full flex-shrink-0 flex-col gap-3.5 overflow-y-auto border-l border-subtle bg-surface-1 shadow-raised-200 duration-300",
          shape.className
        )}
      >
        {children}
      </PageWithPanel>
    </>
  );
});

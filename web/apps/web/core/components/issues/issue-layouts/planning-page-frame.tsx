/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { Fragment, type ReactNode } from "react";
import { PageScrollArea } from "@/components/common/page-scroll-area";
import { AppHeader } from "@/components/core/app-header";
import type { PlanningPageAddress, PlanningPageChrome } from "./planning-page-chrome";
import { PlanningPageHeader } from "./planning-page-header";
import { PlanningPageMobileHeader } from "./planning-page-mobile-header";

type Props = PlanningPageAddress & { chrome: PlanningPageChrome; children: ReactNode };

/**
 * The frame of a cycle's or a module's page: its headers over it, and the host of its dialogs around them all. Keyed by
 * the route's cycle or module (M3 handoff 1, v0 design 7.7): another one, by the header's switcher, a link, a Back or a
 * Forward, mounts its page afresh, so nothing of the one before (its reads, a dialog, days picked, a change still out,
 * the follow-up of nerve's late answer) carries into it. The host is within the key: the dialogs and their follow-ups
 * are the page's, and outlive the header's quick actions, which are under it. The small screen's header says itself
 * when it shows: it is an observer, this frame is not (re-76 F1).
 */
export function PlanningPageFrame({ chrome, children, ...address }: Props) {
  const { workspaceSlug, projectId, entityId } = address;
  const { storeType, ActionsHost } = chrome;
  return (
    <Fragment key={entityId}>
      <ActionsHost workspaceSlug={workspaceSlug} projectId={projectId}>
        <AppHeader
          header={<PlanningPageHeader chrome={chrome} {...address} />}
          mobileHeader={<PlanningPageMobileHeader storeType={storeType} {...address} />}
        />
        <PageScrollArea>{children}</PageScrollArea>
      </ActionsHost>
    </Fragment>
  );
}

/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { useRef } from "react";
import { observer } from "mobx-react";
// nerve imports
import type { RecentVisit } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { Logo } from "@nerve/propel/emoji-icon-picker";
import { calculateTimeAgo } from "@nerve/utils";
// components
import { ListItem } from "@/components/core/list";
import { ButtonAvatars } from "@/components/dropdowns/member/avatar";
// hooks
import { useProject } from "@/hooks/store/use-project";

type Props = {
  /** The route's workspace's slug, whose home lists the visit. */
  workspaceSlug: string;
  /** The visit of a project, as nerve listed it. */
  visit: RecentVisit;
};

/**
 * A project's row of the home's Recents (M7/P7 spec 2.9, R13): its icon, identifier and
 * name, how long ago it was visited; its members, read-only, while the project store gives the project. Its link is the
 * project's work items, which a click follows (ListItem's), Ctrl/⌘ and the middle button in a new tab.
 */
export const RecentProjectRow = observer(function RecentProjectRow({ workspaceSlug, visit }: Props) {
  const { project } = visit;
  // refs
  const ref = useRef<HTMLDivElement>(null);
  // store hooks
  const { getProjectById } = useProject();
  const { language } = useTranslation();
  // derived values
  const held = getProjectById(project.id);

  return (
    <ListItem
      title={project.name}
      itemLink={`/${workspaceSlug}/projects/${project.id}/issues`}
      prependTitleElement={
        <div className="flex flex-shrink-0 items-center gap-2">
          <div className="grid size-8 flex-shrink-0 place-items-center rounded-sm bg-layer-2">
            <Logo logo={project.logo_props} size={16} />
          </div>
          <div className="text-13 font-medium whitespace-nowrap text-placeholder">{project.identifier}</div>
        </div>
      }
      appendTitleElement={
        <div className="flex-shrink-0 text-11 font-medium text-placeholder">
          {calculateTimeAgo(visit.visited_at, language)}
        </div>
      }
      actionableItems={
        held && held.member_ids.length > 0 ? (
          <div className="h-5">
            <ButtonAvatars userIds={held.member_ids} />
          </div>
        ) : undefined
      }
      parentRef={ref}
      className="my-auto border-none !px-2 py-3"
    />
  );
});

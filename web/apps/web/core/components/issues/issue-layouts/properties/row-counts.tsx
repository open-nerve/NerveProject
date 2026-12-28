/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { ComponentType, SVGProps } from "react";
import { observer } from "mobx-react";
import { Link, useParams } from "react-router";
import { Tooltip } from "@makeplane/propel/components/tooltip";
import { AttachOutline, LinkOutline, ViewsOutline } from "@makeplane/propel/icons";
import { useTranslation } from "@nerve/i18n";
import { generateWorkItemLink } from "@nerve/utils";
import { useProject } from "@/hooks/store/use-project";
import { usePlatformOS } from "@/hooks/use-platform-os";
import type { RowPropertyProps } from "./row-property";

// Each shows only on a work item that has some.

const countClassName =
  "flex h-5 flex-shrink-0 items-center justify-center gap-2 overflow-hidden rounded-sm border-[0.5px] border-strong px-2.5 py-1";

/** The work item's sub-work items, a way to them. */
export const RowSubWorkItems = observer(function RowSubWorkItems({ issue }: RowPropertyProps) {
  const { t } = useTranslation();
  const { workspaceSlug } = useParams();
  const { getProjectById } = useProject();
  const { isMobile } = usePlatformOS();
  if (!issue.sub_issues_count) return null;
  const projectIdentifier = getProjectById(issue.project_id)?.identifier;
  const link =
    workspaceSlug && projectIdentifier && Number.isSafeInteger(issue.sequence_id) && issue.sequence_id > 0
      ? generateWorkItemLink({
          workspaceSlug,
          projectId: issue.project_id,
          issueId: issue.id,
          projectIdentifier,
          sequenceId: issue.sequence_id,
        })
      : null;
  const label = `${t("common.sub_work_items")}: ${issue.sub_issues_count}`;
  const content = (
    <>
      <ViewsOutline className="h-3 w-3 flex-shrink-0" />
      <span className="text-caption-sm-regular">{issue.sub_issues_count}</span>
    </>
  );
  return (
    <Tooltip label={label} disabled={isMobile}>
      {link ? (
        <Link
          to={link}
          aria-label={label}
          className={`${countClassName} clickable hover:bg-layer-1`}
          onFocus={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") event.stopPropagation();
          }}
        >
          {content}
        </Link>
      ) : (
        <span className={countClassName}>{content}</span>
      )}
    </Tooltip>
  );
});

/** Information only, so a click still opens the work item like the rest of the row. */
function RowCount({
  name,
  count,
  Icon,
}: {
  name: string;
  count: number;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}) {
  const { isMobile } = usePlatformOS();
  if (!count) return null;
  return (
    <Tooltip label={`${name}: ${count}`} disabled={isMobile}>
      <span className={countClassName}>
        <Icon className="h-3 w-3 flex-shrink-0" aria-hidden="true" />
        <span className="sr-only">{name}</span>
        <span className="text-caption-sm-regular">{count}</span>
      </span>
    </Tooltip>
  );
}

export function RowLinks({ issue }: RowPropertyProps) {
  const { t } = useTranslation();
  return <RowCount name={t("common.links")} count={issue.link_count} Icon={LinkOutline} />;
}

export function RowAttachments({ issue }: RowPropertyProps) {
  const { t } = useTranslation();
  return <RowCount name={t("content_files.title")} count={issue.attachment_count} Icon={AttachOutline} />;
}

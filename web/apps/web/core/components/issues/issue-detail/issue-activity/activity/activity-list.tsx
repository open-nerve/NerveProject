/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import { Link } from "react-router";
import { Tooltip } from "@makeplane/propel/components/tooltip";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { calculateTimeAgo, renderFormattedDate, renderFormattedTime } from "@nerve/utils";
// components
import { Translated } from "@/components/common/translated";
// hooks
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useActorName } from "@/hooks/use-actor-name";
import { usePlatformOS } from "@/hooks/use-platform-os";
// local imports
import { sentenceOf } from "./sentences";

type TIssueActivityItem = {
  activityId: string;
  issueId: string;
  workspaceSlug: string;
  ends: "top" | "bottom" | undefined;
};

/** A row of a work item's activity: who did what (sentenceOf), and how long ago; nothing for a field it does not know. */
export const IssueActivityItem = observer(function IssueActivityItem(props: TIssueActivityItem) {
  const { activityId, issueId, workspaceSlug, ends } = props;
  // hooks
  const translation = useTranslation();
  const {
    activity: { getActivityById },
  } = useIssueDetail();
  const { isMobile } = usePlatformOS();
  // derived values
  const { t, language } = translation;
  const activity = getActivityById(issueId, activityId);
  const sentence = activity && sentenceOf(activity, { ...translation, workspaceSlug });
  if (!sentence) return null;

  return (
    <div
      className={`relative flex items-center gap-3 text-caption-sm-regular ${
        ends === "top" ? `pb-2` : ends === "bottom" ? `pt-2` : `py-2`
      }`}
    >
      <div className="absolute top-0 bottom-0 left-[13px] w-px bg-layer-3" aria-hidden />
      <div className="z-[4] flex h-7 w-7 flex-shrink-0 items-center justify-center overflow-hidden rounded-lg border border-subtle bg-layer-2 text-secondary shadow-raised-100">
        {sentence.icon}
      </div>
      <div className="w-full truncate text-secondary">
        <span>
          <Translated
            i18nKey={sentence.i18nKey}
            values={{ ...sentence.values, actor: <Actor actorId={activity.actor_id} workspaceSlug={workspaceSlug} /> }}
          />
        </span>{" "}
        <Tooltip
          disabled={isMobile}
          label={t("issue.activity.moment", {
            date: renderFormattedDate(activity.created_at, language),
            time: renderFormattedTime(activity.created_at),
          })}
        >
          <span className="whitespace-nowrap text-tertiary">{calculateTimeAgo(activity.created_at, language)}</span>
        </Tooltip>
      </div>
    </div>
  );
});

/** Who did it, as useActorName shows him (P4 spec R22): a member links to his profile. */
const Actor = observer(function Actor({ actorId, workspaceSlug }: { actorId: string | null; workspaceSlug: string }) {
  const actor = useActorName(actorId);
  if (!actor.member) return <span className="font-medium text-primary">{actor.name}</span>;
  return (
    <Link to={`/${workspaceSlug}/profile/${actorId}`} className="font-medium text-primary hover:underline">
      {actor.name}
    </Link>
  );
});

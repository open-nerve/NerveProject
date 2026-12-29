/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useRef } from "react";
import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
import { PlainButton } from "@nerve/propel/button";
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { handFocus } from "@/lib/focus";
import { DetailResourceError } from "../resource-error";
// components
import { LinkList } from "../../issue-detail/links";
// helper
import { useLinkOperations } from "./helper";
import { useLinkMetadataRefresh } from "./use-link-metadata-refresh";

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  disabled: boolean;
  active?: boolean;
};

export const IssueLinksCollapsibleContent = observer(function IssueLinksCollapsibleContent(props: Props) {
  const { workspaceSlug, projectId, issueId, disabled, active = true } = props;
  const { t } = useTranslation();
  const refresh = useLinkMetadataRefresh({ workspaceSlug, projectId, issueId, active });

  // helper
  const handleLinkOperations = useLinkOperations(workspaceSlug, projectId, issueId);

  const { link } = useIssueDetail();
  const links = useRef<HTMLDivElement>(null);
  return (
    <>
      <DetailResourceError
        error={link.getError(issueId)}
        retry={refresh.retry}
        workspaceSlug={workspaceSlug}
        projectId={projectId}
        issueId={issueId}
      />
      {refresh.expired && !link.getError(issueId) && (
        <div role="status">
          {t("links.metadata.expired")}{" "}
          <PlainButton
            loading={refresh.busy}
            onClick={(event) => {
              // No RetryRead: no read has failed here. It begins another wait for the titles, and goes with the message
              // as it is pressed, not once nerve has answered.
              handFocus(event.currentTarget, () => links.current);
              void refresh.retry();
            }}
          >
            {t("common.retry")}
          </PlainButton>
        </div>
      )}
      <div ref={links}>
        <LinkList issueId={issueId} linkOperations={handleLinkOperations} disabled={disabled} />
      </div>
    </>
  );
});

/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useCallback, useRef } from "react";
import { observer } from "mobx-react";
// computed
import { useIssueDetail } from "@/hooks/store/use-issue-detail";
import { useLeavingFocus } from "@/hooks/use-leaving-focus";
// local imports
import { IssueLinkItem } from "./link-item";
import type { TLinkOperations } from "./types";

type TLinkOperationsModal = Pick<TLinkOperations, "remove">;

type TLinkList = {
  issueId: string;
  linkOperations: TLinkOperationsModal;
  disabled?: boolean;
};

export const LinkList = observer(function LinkList(props: TLinkList) {
  // props
  const { issueId, linkOperations, disabled = false } = props;
  // hooks
  const {
    link: { getLinksByIssueId },
  } = useIssueDetail();

  const issueLinks = getLinksByIssueId(issueId);
  const list = useRef<HTMLDivElement>(null);
  // To the options of the link beside the deleted one, or, no link left and the section about to go, to what adds one.
  const land = useCallback((linkId: string | undefined) => {
    const next =
      linkId === undefined
        ? list.current?.closest("[data-issue-widgets]")?.querySelector<HTMLElement>("[data-add-link]")
        : list.current?.querySelector<HTMLElement>(`[data-link-id="${linkId}"] button[aria-haspopup="menu"]`);
    next?.focus();
  }, []);
  const { hold, lost } = useLeavingFocus(issueLinks ?? [], land);

  if (!issueLinks) return null;

  return (
    <div ref={list} className="flex flex-col gap-2">
      {issueLinks.map((linkId) => (
        <div
          key={linkId}
          data-link-id={linkId}
          onFocus={() => hold(linkId)}
          onBlur={(event) => lost(event.relatedTarget)}
        >
          <IssueLinkItem issueId={issueId} linkId={linkId} linkOperations={linkOperations} isNotAllowed={disabled} />
        </div>
      ))}
    </div>
  );
});

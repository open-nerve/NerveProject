/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { MutableRefObject } from "react";
// components
// types
import { IssueBlockRoot } from "./block-root";

interface Props {
  issueIds: string[] | undefined;
  groupId: string;
  containerRef: MutableRefObject<HTMLDivElement | null>;
  isDragAllowed: boolean;
  canDropOverIssue: boolean;
}

export function IssueBlocksList(props: Props) {
  const { issueIds, groupId, containerRef, isDragAllowed, canDropOverIssue } = props;

  return (
    <div className="relative h-full w-full">
      {issueIds &&
        issueIds.length > 0 &&
        issueIds.map((issueId: string, index: number) => (
          <IssueBlockRoot
            key={issueId}
            issueId={issueId}
            nestingLevel={0}
            spacingLeft={0}
            containerRef={containerRef}
            groupId={groupId}
            isLastChild={index === issueIds.length - 1}
            isDragAllowed={isDragAllowed}
            canDropOverIssue={canDropOverIssue}
          />
        ))}
    </div>
  );
}

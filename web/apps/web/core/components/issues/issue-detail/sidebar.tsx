/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@nerve/i18n";
// local imports
import { IssueProperties } from "./properties";
import type { TIssueOperations } from "./use-issue-operations";

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  issueOperations: TIssueOperations;
  isEditable: boolean;
};

export function IssueDetailsSidebar({ isEditable, ...issue }: Props) {
  const { t } = useTranslation();

  return (
    <div className="flex h-full w-full flex-col items-center divide-y-2 divide-subtle-1 overflow-hidden">
      <div className="h-full w-full overflow-y-auto px-6">
        <h5 className="mt-5 text-body-xs-medium">{t("common.properties")}</h5>
        <IssueProperties look="sidebar" {...issue} disabled={!isEditable} />
      </div>
    </div>
  );
}

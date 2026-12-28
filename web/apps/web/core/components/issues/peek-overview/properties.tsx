/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@nerve/i18n";
// local imports
import { IssueProperties } from "../issue-detail/properties";
import type { TIssueOperations } from "../issue-detail/use-issue-operations";

type Props = {
  workspaceSlug: string;
  projectId: string;
  issueId: string;
  issueOperations: TIssueOperations;
  disabled: boolean;
};

export function PeekOverviewProperties(props: Props) {
  const { t } = useTranslation();

  return (
    <div>
      <h6 className="text-body-xs-medium">{t("common.properties")}</h6>
      <IssueProperties look="peek" {...props} />
    </div>
  );
}

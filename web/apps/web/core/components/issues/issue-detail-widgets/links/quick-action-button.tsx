/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React from "react";
import { observer } from "mobx-react";
import { useTranslation } from "@nerve/i18n";
import { AddOutline } from "@makeplane/propel/icons";
// hooks
import { useIssueDetailModals } from "@/hooks/store/use-issue-detail";

type Props = {
  customButton?: React.ReactNode;
  disabled?: boolean;
};

export const IssueLinksActionButton = observer(function IssueLinksActionButton(props: Props) {
  const { customButton, disabled = false } = props;
  const { t } = useTranslation();
  // store hooks
  const { toggleIssueLinkModal } = useIssueDetailModals();

  // handlers
  const handleOnClick = (e: React.MouseEvent<HTMLButtonElement, MouseEvent>) => {
    e.preventDefault();
    e.stopPropagation();
    toggleIssueLinkModal(true);
  };

  return (
    <button type="button" data-add-link aria-label={t("issue.add.link")} onClick={handleOnClick} disabled={disabled}>
      {customButton ? customButton : <AddOutline className="h-4 w-4" />}
    </button>
  );
});

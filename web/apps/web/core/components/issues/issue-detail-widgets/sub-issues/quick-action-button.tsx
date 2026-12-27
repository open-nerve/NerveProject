/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import React from "react";
import { observer } from "mobx-react";
// nerve imports
import { useTranslation } from "@nerve/i18n";
import { AddOutline, WorkItemsOutline } from "@makeplane/propel/icons";

import { CustomMenu } from "@nerve/ui";
// hooks
import { useIssueDetail, useIssueDetailModals } from "@/hooks/store/use-issue-detail";

type Props = {
  issueId: string;
  customButton?: React.ReactNode;
};

export const SubIssuesActionButton = observer(function SubIssuesActionButton(props: Props) {
  const { issueId, customButton } = props;
  // translation
  const { t } = useTranslation();
  // store hooks
  const {
    issue: { getIssueById },
  } = useIssueDetail();
  const { openSubIssueDialog } = useIssueDetailModals();

  // derived values
  const issue = getIssueById(issueId);

  if (!issue) return <></>;

  // options
  const optionItems = [
    {
      i18n_label: "common.create_new",
      icon: <AddOutline className="h-3 w-3" />,
      onClick: () => openSubIssueDialog("create", issueId),
    },
    {
      i18n_label: "common.add_existing",
      icon: <WorkItemsOutline className="h-3 w-3" />,
      onClick: () => openSubIssueDialog("existing", issueId),
    },
  ];

  // button element
  const customButtonElement = customButton ? <>{customButton}</> : <AddOutline className="h-4 w-4" />;

  return (
    <CustomMenu
      ariaLabel={t("issue.add.sub_issue")}
      customButton={customButtonElement}
      placement="bottom-start"
      closeOnSelect
    >
      {optionItems.map((item) => (
        <CustomMenu.MenuItem
          key={item.i18n_label}
          onClick={() => {
            item.onClick();
          }}
        >
          <div className="flex items-center gap-2">
            {item.icon}
            <span>{t(item.i18n_label)}</span>
          </div>
        </CustomMenu.MenuItem>
      ))}
    </CustomMenu>
  );
});

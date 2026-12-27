/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { observer } from "mobx-react";
import type { Issue } from "@nerve/api-client";
import { useTranslation } from "@nerve/i18n";
import { Row } from "@nerve/ui";

type Props = {
  issue: Issue;
};

export const SpreadsheetLinkColumn = observer(function SpreadsheetLinkColumn(props: Props) {
  const { issue } = props;
  const { t } = useTranslation();

  return (
    <Row className="flex h-11 w-full items-center border-b-[0.5px] border-subtle px-2.5 px-page-x py-1 text-11 hover:bg-layer-1">
      {t("common.link_count", { count: issue.link_count ?? 0 })}
    </Row>
  );
});

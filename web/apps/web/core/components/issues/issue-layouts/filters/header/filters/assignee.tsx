/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { useTranslation } from "@nerve/i18n";
// components
import { FilterMembers } from "@/components/common/filters/members";

type Props = {
  appliedFilters: string[] | null;
  handleUpdate: (val: string) => void;
  searchQuery: string;
  memberIds: string[] | undefined;
};

export function FilterAssignees(props: Props) {
  const { t } = useTranslation();
  return <FilterMembers {...props} title={t("common.assignee")} />;
}

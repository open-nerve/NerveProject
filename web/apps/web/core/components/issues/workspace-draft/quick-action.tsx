/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import type { TContextMenuItem } from "@nerve/ui";
import { QuickActionsMenu } from "@/components/common/quick-actions-menu";

export interface Props {
  MENU_ITEMS: TContextMenuItem[];
  label: string;
}

export function WorkspaceDraftIssueQuickActions({ MENU_ITEMS, label }: Props) {
  return <QuickActionsMenu items={MENU_ITEMS} label={label} placement="bottom-end" menuItemsClassName="z-[14]" />;
}

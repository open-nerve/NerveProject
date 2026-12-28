/**
 * Copyright (c) 2023-present Plane Software, Inc. and contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * See the LICENSE file for details.
 */

import { BoardOutline, CalendarOutline, ListOutline, TableOutline } from "@makeplane/propel/icons";
import type { ISvgIcons } from "@nerve/propel/icons";
import type { TIssueLayout } from "@nerve/types";
import { EIssueLayoutTypes } from "@nerve/types";

const ICONS: Record<TIssueLayout, typeof ListOutline> = {
  [EIssueLayoutTypes.LIST]: ListOutline,
  [EIssueLayoutTypes.KANBAN]: BoardOutline,
  [EIssueLayoutTypes.CALENDAR]: CalendarOutline,
  [EIssueLayoutTypes.SPREADSHEET]: TableOutline,
};

export function IssueLayoutIcon({
  layout,
  size,
  ...props
}: { layout: TIssueLayout; size?: number } & Omit<ISvgIcons, "width" | "height">) {
  const Icon = ICONS[layout];
  return <Icon {...props} {...(size && { width: size, height: size })} />;
}

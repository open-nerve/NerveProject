/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { View, ViewCreate } from "@nerve/api-client";
import { getComputedDisplayProperties } from "@nerve/utils";

/**
 * What a view keeps besides who it is (its name, description and icon), in nerve's words (ViewCreate): its filters, its
 * display filters and its display properties. The view's dialog never shows them (P6a spec 2.4, R28): its page changes
 * them, which Update view saves.
 */
export type ViewContent = Pick<ViewCreate, "filters" | "display_filters" | "display_properties">;

/**
 * What a workspace's default view shows before its page changes it (M7/P6b spec 2.4, 2.11, R8): the web app's own
 * choice, as nerve keeps none of these views. The spreadsheet without grouping, the newest first, with every property.
 */
export const DEFAULT_VIEW_DISPLAY: Pick<View, "display_filters" | "display_properties"> = {
  display_filters: {
    layout: "spreadsheet",
    group_by: null,
    sub_group_by: null,
    order_by: "-created_at",
    sub_issue: true,
    show_empty_groups: true,
    calendar: { layout: "month", show_weekends: false },
  },
  display_properties: getComputedDisplayProperties(),
};

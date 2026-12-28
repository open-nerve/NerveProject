/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { SPREADSHEET_PROPERTY_DETAILS, type SpreadsheetProperty } from "@nerve/constants";
import type { IIssueDisplayFilterOptions } from "@nerve/types";
import { listOrder } from "@/lib/issue-list/display-words";

/** Both the menu and the accessible column state project the confirmed preference. */
export function spreadsheetSort(property: SpreadsheetProperty, display: IIssueDisplayFilterOptions) {
  const propertyDetails = SPREADSHEET_PROPERTY_DETAILS[property];
  const selectedOrder = listOrder(display.order_by);
  const active =
    selectedOrder === propertyDetails.ascendingOrderKey || selectedOrder === propertyDetails.descendingOrderKey;
  const direction = !active ? "none" : selectedOrder.startsWith("-") ? "descending" : "ascending";
  return { propertyDetails, selectedOrder, direction } as const;
}

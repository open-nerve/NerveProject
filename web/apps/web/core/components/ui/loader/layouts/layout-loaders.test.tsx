/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { CalendarLayoutLoader } from "./calendar-layout-loader";
import { ListLayoutLoader } from "./list-layout-loader";
import { SpreadsheetLayoutLoader } from "./spreadsheet-layout-loader";

// What stands for a layout while it loads keeps its shape as the page renders again: a row that changed its widths, or
// a day that gained a block, would flicker.
it.each<{ layout: string; Loader: ComponentType }>([
  { layout: "list", Loader: ListLayoutLoader },
  { layout: "spreadsheet", Loader: SpreadsheetLayoutLoader },
  { layout: "calendar", Loader: CalendarLayoutLoader },
])("the $layout's placeholder has the same shape at every render", ({ Loader }) => {
  const first = renderToStaticMarkup(<Loader />);
  expect(renderToStaticMarkup(<Loader />)).toBe(first);
});

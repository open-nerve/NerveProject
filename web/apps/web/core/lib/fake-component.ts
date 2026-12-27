/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

/** What a hook gives in a component drawn once, for the tests of what it gives alone: nothing stays on the page. */
export function drawnOnce<T>(hook: () => T): T {
  const given: T[] = [];
  renderToStaticMarkup(
    createElement(() => {
      given.push(hook());
      return null;
    })
  );
  return given[0]!;
}

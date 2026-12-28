/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";

/** What React hands each hook to, for as long as a component is drawn (its own name for it). */
const { __CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE: drawing } = React as unknown as Record<
  string,
  { H: object } | undefined
>;

/**
 * What a hook gives in a component drawn once, for the tests of what it gives alone: nothing stays on the page. No
 * effect runs in such a drawing, so a hook that has one is refused here, rather than tested without it: draw() a
 * component that uses it.
 */
export function drawnOnce<T>(hook: () => T): T {
  const given: T[] = [];
  renderToStaticMarkup(
    React.createElement(() => {
      if (!drawing?.H) throw new Error("drawnOnce does not find where this React keeps its hooks");
      drawing.H = new Proxy(drawing.H, {
        get: (hooks, name) => {
          if (String(name).endsWith("Effect")) throw new Error(`drawnOnce runs no ${String(name)}: draw() a component`);
          return Reflect.get(hooks, name);
        },
      });
      given.push(hook());
      return null;
    })
  );
  return given[0]!;
}

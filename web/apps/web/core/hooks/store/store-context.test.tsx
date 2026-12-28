/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { useWorkspace } from "./use-workspace";

function Page() {
  return useWorkspace().currentWorkspace?.name;
}

it("says of a component outside the stores' provider that it is, and what it read", () => {
  expect(() => renderToStaticMarkup(<Page />)).toThrow("The stores' workspaceRoot was read outside a StoreContext");
});

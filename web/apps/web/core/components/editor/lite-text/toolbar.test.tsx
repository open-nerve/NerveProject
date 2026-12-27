// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { TOOLBAR_ITEMS } from "@nerve/editor";
import { IssueCommentToolbar } from "./toolbar";

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let root: Root;
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
});

it("names each button of the comment's toolbar as its tooltip does", async () => {
  const executed = vi.fn();
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () =>
    root.render(
      <IssueCommentToolbar
        executeCommand={executed}
        handleSubmit={() => {}}
        isCommentEmpty
        isSubmitting={false}
        showSubmitButton={false}
        editorRef={null}
      />
    )
  );
  const items = Object.values(TOOLBAR_ITEMS).flat();
  const buttons = [...document.querySelectorAll("button")];
  expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual(items.map((item) => item.i18n_name));
  await act(async () => buttons[0]!.click());
  expect(executed).toHaveBeenCalledExactlyOnceWith(items[0]);
});

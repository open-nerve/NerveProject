// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, startTransition, useState } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { expect, it, onTestFinished } from "vitest";
import { useCommentInput } from "./use-comment-input";

// React may draw a change later than what must be drawn at once, as one made in a transition is: a render in between,
// for a store's change or an editor's own flushSync, is of the state before it.
it("a render of the state before the last change takes nothing back from it", async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  onTestFinished(async () => {
    await act(async () => root.unmount());
    host.remove();
  });
  let input!: ReturnType<typeof useCommentInput>;
  let redraw!: (count: number) => void;
  const drawn: string[] = [];
  function Host() {
    [, redraw] = useState(0);
    input = useCommentInput("new-comment", "<p></p>");
    drawn.push(input.value.html);
    return null;
  }
  await act(async () => root.render(<Host />));
  await act(async () => {
    startTransition(() => input.change("<p>typed</p>"));
    flushSync(() => redraw(1));
    expect(drawn.at(-1), "drawn before the change is").toBe("<p></p>");
    expect(input.edited()).toBe(true);
    input.select(["file"]);
  });
  expect(input.value).toMatchObject({ html: "<p>typed</p>", attachmentIDs: ["file"], revision: 1 });
});

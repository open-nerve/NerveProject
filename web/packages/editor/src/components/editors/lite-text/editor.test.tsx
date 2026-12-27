/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getEditorMetaData } from "../../../editor-test-fixture";
import { LiteTextEditorWithRef } from "./editor";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const noExtensionsDisabled: never[] = [];
const editorProps = { attributes: { "aria-label": "Comment" } };
const mentionHandler = { getMentionedEntityDetails: () => undefined, renderComponent: () => null };
let host: HTMLElement;
let root: Root;

beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
});

// A comment box, whose host renders again on every key and passes new callbacks each time.
const render = async (props: { onEnterKeyPress?: () => void; placeholder?: string; initialValue?: string }) => {
  await act(async () =>
    root.render(
      <LiteTextEditorWithRef
        id="comment"
        editable
        disabledExtensions={noExtensionsDisabled}
        editorProps={editorProps}
        label="Text"
        getEditorMetaData={getEditorMetaData}
        initialValue="<p>hello</p>"
        mentionHandler={mentionHandler}
        {...props}
      />
    )
  );
  return vi.waitFor(() => {
    const field = host.querySelector<HTMLElement>(".ProseMirror");
    expect(field).not.toBeNull();
    return field!;
  });
};
const pressEnter = async (field: HTMLElement, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...init });
  await act(async () => field.dispatchEvent(event));
  return event;
};

it("sends Enter to the callback of the latest render, in the same editor", async () => {
  const called: number[] = [];
  const field = await render({ onEnterKeyPress: () => called.push(1) });
  await pressEnter(field);
  for (const generation of [2, 3])
    // oxlint-disable-next-line no-await-in-loop -- one render after the other
    expect(await render({ onEnterKeyPress: () => called.push(generation) })).toBe(field);
  const enter = await pressEnter(field);
  expect(called).toEqual([1, 3]);
  expect(enter.defaultPrevented).toBe(true);
  expect(field.textContent).toBe("hello");
});

it.each([{ isComposing: true }, { keyCode: 229 }])(
  "leaves the Enter that ends a composition to the input method: %o",
  async (composing) => {
    const send = vi.fn();
    const field = await render({ onEnterKeyPress: send });
    const enter = await pressEnter(field, composing);
    expect(send).not.toHaveBeenCalled();
    expect(enter.defaultPrevented).toBe(false);
    await pressEnter(field);
    expect(send).toHaveBeenCalledTimes(1);
  }
);

it("shows the placeholder of the latest render", async () => {
  const field = await render({ placeholder: "Add a comment", initialValue: "<p></p>" });
  const placeholder = () => field.querySelector("[data-placeholder]")?.getAttribute("data-placeholder");
  expect(placeholder()).toBe("Add a comment");
  expect(await render({ placeholder: "添加评论", initialValue: "<p></p>" })).toBe(field);
  expect(placeholder()).toBe("添加评论");
});

/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, createRef } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { EditorRefApi, ILiteTextEditorProps } from "@/types";
import { LiteTextEditorWithRef } from "./lite-text";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
let see: (isIntersecting: boolean) => Promise<void>;
const ref = createRef<EditorRefApi>();

beforeEach(() => {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(report: IntersectionObserverCallback) {
        see = (isIntersecting) =>
          act(async () => report([{ isIntersecting } as IntersectionObserverEntry], this as never));
      }
      observe() {}
      disconnect() {}
    }
  );
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const NONE_DISABLED: ILiteTextEditorProps["disabledExtensions"] = [];
const MENTION = '<mention-component entity_identifier="ada" entity_name="user_mention"></mention-component>';
const TEXT = `<p>ask ${MENTION}, see <a href="https://example.com">there</a></p>`;

const task = (what: string) => `<li data-type="taskItem" data-checked="false"><p>${what}</p></li>`;

const show = (html: string, props: Partial<ILiteTextEditorProps> = {}) =>
  act(async () =>
    root.render(
      <LiteTextEditorWithRef
        ref={ref}
        id="comment"
        isBuiltWhenSeen
        editable={false}
        initialValue={html}
        disabledExtensions={NONE_DISABLED}
        getEditorMetaData={() => ({ file_assets: [], user_mentions: [] })}
        mentionHandler={{ renderComponent: ({ entity_identifier }) => <b>@{entity_identifier}</b> }}
        {...props}
      />
    )
  );
const text = () => host.querySelector(".ProseMirror")?.textContent;

it("has the text of a comment without an editor until it is seen, and then in one", async () => {
  await show(TEXT);
  expect(text()).toBe("ask @ada, see there");
  expect(host.querySelector("a")?.getAttribute("href")).toBe("https://example.com");
  expect(host.querySelector("#editor-container-comment")).not.toBeNull();
  await see(false);
  expect(ref.current).toBeNull();

  // at no time without the whole text, or with two of it
  const shown = () =>
    [...host.querySelectorAll(".ProseMirror")]
      .filter((element) => !element.closest(".hidden"))
      .map(({ textContent }) => textContent);
  const drawn: ReturnType<typeof shown>[] = [];
  const observer = new MutationObserver(() => drawn.push(shown()));
  observer.observe(host, { attributes: true, childList: true, subtree: true });
  const still = host.querySelector(".ProseMirror");
  await see(true);
  await vi.waitFor(() => expect(still!.isConnected).toBe(false));
  observer.disconnect();
  expect(ref.current).not.toBeNull();
  expect(new Set(drawn.map((texts) => texts.join("|")))).toEqual(new Set(["ask @ada, see there"]));
});

it("names its tasks as an editor does", async () => {
  await show(`<ul data-type="taskList">${task("Buy milk")}${task("")}</ul>`);
  const names = () => [...host.querySelectorAll("input")].map(({ ariaLabel }) => ariaLabel);
  expect(names()).toEqual(["Task item checkbox for Buy milk", "Task item checkbox for empty task item"]);
  const still = names();
  await see(true);
  await vi.waitFor(() => expect(ref.current).not.toBeNull());
  await vi.waitFor(() => expect(host.querySelectorAll(".ProseMirror")).toHaveLength(1));
  expect(names()).toEqual(still);
});

it("asks for no image, whose address may be anybody's", async () => {
  const address = "https://elsewhere.example/seen.png";
  const image = `<img src="${address}"><image-component src="${address}"></image-component>`;
  await show(
    `<p>first ${image}</p>${image}<table><tbody><tr><td>${image}</td></tr></tbody></table>` +
      `<div data-block-type="callout-component" data-logo-in-use="emoji" data-emoji-url="${address}">${image}</div>` +
      `<ul data-type="taskList"><li data-type="taskItem">${image}</li></ul><p><span data-type="emoji" data-name="x">${image}</span></p>`
  );
  expect(text()).toContain("first");
  expect(host.innerHTML).not.toContain("elsewhere.example");
  expect(host.querySelector("img,picture,video,source")).toBeNull();
});

it("has the text as it is now, where that changes before it is seen", async () => {
  await show("<p>first</p>");
  await show("<p>second</p>");
  expect(text()).toBe("second");
  await see(true);
  await vi.waitFor(() => expect(ref.current).not.toBeNull());
  expect(text()).toBe("second");
});

it("keeps the elements that the browser's own search has found, until the page has the focus again", async () => {
  await show(TEXT);
  vi.mocked(document.hasFocus).mockReturnValue(false);
  await see(true);
  expect(ref.current).toBeNull();
  vi.mocked(document.hasFocus).mockReturnValue(true);
  await act(async () => void window.dispatchEvent(new Event("focus")));
  await vi.waitFor(() => expect(ref.current).not.toBeNull());
});

it.each([
  {
    what: "the focus",
    event: "focusin",
    hold: () => host.querySelector("a")!.focus(),
    leave: () => host.querySelector("a")!.blur(),
  },
  {
    what: "a selection",
    event: "selectionchange",
    hold: () => getSelection()!.selectAllChildren(host.querySelector("p")!),
    leave: () => getSelection()!.removeAllRanges(),
  },
])("keeps the elements that $what is in, until it is elsewhere", async ({ event, hold, leave }) => {
  await show(TEXT);
  hold();
  await see(true);
  expect(ref.current).toBeNull();
  await act(async () => {
    leave();
    document.dispatchEvent(new Event(event));
  });
  await vi.waitFor(() => expect(ref.current).not.toBeNull());
});

it.each([
  { kind: "code", html: "<pre><code>x</code></pre>" },
  { kind: "an image", html: "<image-component></image-component>" },
  {
    kind: "a callout",
    html: '<div data-block-type="callout-component"><p>x</p></div>',
  },
])("has an editor for $kind as soon as it is seen, whatever has the focus", async ({ html }) => {
  await show(html);
  vi.mocked(document.hasFocus).mockReturnValue(false);
  await see(true);
  await vi.waitFor(() => expect(ref.current).not.toBeNull());
});

it("builds the editor of a text that can be changed at once", async () => {
  await show(TEXT, { editable: true });
  await vi.waitFor(() => expect(ref.current).not.toBeNull());
});

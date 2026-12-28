/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act, createRef, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { EditorRefApi, ILiteTextEditorProps } from "@/types";
import { LiteTextEditorWithRef } from "./lite-text";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let host: HTMLElement;
/** The reports of the observers, each of which is told at first where it is. */
const observing = new Set<() => void>();
let isSeen: boolean;
const see = (value: boolean) =>
  act(async () => {
    isSeen = value;
    for (const report of observing) report();
  });
const ref = createRef<EditorRefApi>();

beforeEach(() => {
  isSeen = false;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      private readonly report: () => void;
      constructor(report: IntersectionObserverCallback) {
        this.report = () => report([{ isIntersecting: isSeen } as IntersectionObserverEntry], this as never);
      }
      observe() {
        observing.add(this.report);
        queueMicrotask(() => observing.has(this.report) && this.report());
      }
      disconnect() {
        observing.delete(this.report);
      }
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
const IMAGE = "0198c9a0-0000-7000-8000-000000000001";
const TEXT = `<p>ask ${MENTION}, see <a href="https://example.com">there</a></p>`;

const task = (what: string) => `<li data-type="taskItem" data-checked="false"><p>${what}</p></li>`;

const Comment = ({ html, props }: { html: string; props?: Partial<ILiteTextEditorProps> }) => (
  <LiteTextEditorWithRef
    ref={ref}
    id="comment"
    isBuiltWhenSeen
    editable={false}
    initialValue={html}
    disabledExtensions={NONE_DISABLED}
    label="Text"
    getEditorMetaData={() => ({ file_assets: [], user_mentions: [] })}
    mentionHandler={{ renderComponent: ({ entity_identifier }) => <b>@{entity_identifier}</b> }}
    {...props}
  />
);
const show = (html: string, props?: Partial<ILiteTextEditorProps>) =>
  act(async () => root.render(<Comment html={html} props={props} />));
const text = () => host.querySelector(".ProseMirror")?.textContent;
/** Until the editor has taken the place of the text. */
const isBuilt = () =>
  vi.waitFor(() => expect([...host.querySelectorAll(".ProseMirror")].map(({ role }) => role)).toEqual(["textbox"]));

it("has the text of a comment without an editor until it is seen, and then in one", async () => {
  await show(TEXT);
  expect(text()).toBe("ask @ada, see there");
  expect(host.querySelector("a")?.getAttribute("href")).toBe("https://example.com");
  expect(host.querySelector("#editor-container-comment")).not.toBeNull();
  await see(false);
  expect(ref.current).toBeNull();

  // at no time without the whole text, or with two of it
  const shown = () => [...host.querySelectorAll(".ProseMirror")].map(({ textContent }) => textContent);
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

it("has the link of an image, which it does not load", async () => {
  await show('<a href="https://example.com/a"><img src="https://elsewhere.example/seen.png"></a>');
  const links = () =>
    [...host.querySelectorAll("a")].map((link) => [link.href, link.target, link.rel, link.className, link.innerHTML]);
  expect(host.querySelector("a")?.href).toBe("https://example.com/a");
  const still = links();
  await see(true);
  await isBuilt();
  expect(links()).toEqual(still);
});

it("names its tasks as an editor does", async () => {
  await show(`<ul data-type="taskList">${task("Buy milk")}${task("")}</ul>`);
  const names = () => [...host.querySelectorAll("input")].map(({ ariaLabel }) => ariaLabel);
  expect(names()).toEqual(["Task item checkbox for Buy milk", "Task item checkbox for empty task item"]);
  const still = names();
  await see(true);
  await isBuilt();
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

it("has it after the effects of React have run twice, too, as in development", async () => {
  await act(async () =>
    root.render(
      <StrictMode>
        <Comment html={`${TEXT}<ul data-type="taskList">${task("Buy milk")}</ul>`} />
      </StrictMode>
    )
  );
  expect(text()).toBe("ask @ada, see thereBuy milk");
  await see(true);
  await isBuilt();
  expect(text()).toBe("ask @ada, see thereBuy milk");
});

it("has tasks that cannot be ticked, as an editor that is only read", async () => {
  await show(`<ul data-type="taskList">${task("Buy milk")}</ul>`);
  // a click, and the key for one
  host.querySelector("input")!.click();
  expect(host.querySelector("input")!.checked).toBe(false);
});

it("keeps the place of an image whose size is known, and says nothing of it", async () => {
  const image = (attributes: string) => `<image-component src="${IMAGE}" ${attributes}></image-component>`;
  const placeOf = async (attributes: string) => {
    await show(image(attributes));
    expect(text()).toBe("");
    const { width, aspectRatio } = host.querySelector<HTMLElement>(".ProseMirror [style]")?.style ?? {};
    return [width, aspectRatio];
  };
  expect(await placeOf('width="200px" height="100px" aspectratio="2"')).toEqual(["200px", "2 / 1"]);
  expect(await placeOf('width="200" height="100"')).toEqual(["200px", "2 / 1"]);
  const nowhere = [undefined, undefined];
  expect(await placeOf('width="35%" height="auto" aspectratio="2"')).toEqual(nowhere);
  expect(await placeOf('width="200px"')).toEqual(nowhere);
  // as anybody may say of an image, to have the page as long as it gets
  expect(await placeOf('width="200px" aspectratio="0.0001"')).toEqual(nowhere);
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

const HOLDS = [
  {
    what: "the focus",
    hold: () => host.querySelector("a")!.focus(),
    leave: () => host.querySelector("a")!.blur(),
  },
  {
    what: "a selection",
    hold: () => getSelection()!.selectAllChildren(host.querySelector("p")!),
    leave: () => {
      getSelection()!.removeAllRanges();
      document.dispatchEvent(new Event("selectionchange"));
    },
  },
];
it.each(HOLDS)("keeps the elements that $what is in, until it is elsewhere", async ({ hold, leave }) => {
  await show(TEXT);
  hold();
  await see(true);
  expect(ref.current).toBeNull();
  await act(async () => leave());
  await isBuilt();
});

it.each(HOLDS)("keeps the elements that $what gets into while the editor is built", async ({ hold, leave }) => {
  await show(TEXT);
  const still = host.querySelector(".ProseMirror")!;
  vi.useFakeTimers({ toFake: ["setTimeout"] });
  await see(true);
  hold();
  await act(async () => void vi.runAllTimers());
  vi.useRealTimers();
  expect(ref.current).not.toBeNull();
  await see(true);
  expect(still.isConnected).toBe(true);
  await act(async () => leave());
  await vi.waitFor(() => expect(still.isConnected).toBe(false));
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

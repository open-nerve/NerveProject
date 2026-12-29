/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiteTextEditorWithRef, RichTextEditorWithRef } from "@/components/editors";
import type { TMentionHandler, TMentionSection } from "@/types";
import { ADA, bare, getEditorMetaData, selectBars, typeText } from "../editor-test-fixture";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const noExtensionsDisabled: never[] = [];
const adas: TMentionSection[] = [
  {
    key: "users",
    items: ["Ada Lovelace", "Ada Yonath"].map((title) => ({
      id: title,
      title,
      entity_identifier: title,
      entity_name: "user_mention",
      icon: null,
    })),
  },
];
// as the app finds them: by a part of the name
const search = vi.fn(async (query: string) => ("ada lovelace, ada yonath".includes(query.toLowerCase()) ? adas : []));
const send = vi.fn();
const mentionHandler = {
  getMentionedEntityDetails: () => ({ display_name: ADA.display_name }),
  renderComponent: () => null,
  openSearch: () => search,
};

let host: HTMLElement;
let root: Root;
const scrollDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "scrollIntoView");

beforeEach(() => {
  // oxlint-disable-next-line no-extend-native -- jsdom lacks layout scrolling
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: () => {} });
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  search.mockClear();
  send.mockClear();
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  // oxlint-disable-next-line no-extend-native -- restore the missing test-environment descriptor.
  if (scrollDescriptor) Object.defineProperty(HTMLElement.prototype, "scrollIntoView", scrollDescriptor);
  else Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

const mount = async (
  kind: "comment" | "description",
  content = "<p>|</p>",
  mentions: TMentionHandler = mentionHandler
) => {
  const props = {
    id: "editor",
    editable: true,
    disabledExtensions: noExtensionsDisabled,
    label: "Text",
    getEditorMetaData,
    initialValue: content,
    mentionHandler: mentions,
  };
  await act(async () =>
    root.render(
      kind === "comment" ? (
        <LiteTextEditorWithRef {...props} onEnterKeyPress={send} />
      ) : (
        <RichTextEditorWithRef {...props} />
      )
    )
  );
  const { editor } = await vi.waitFor(() => {
    const field = host.querySelector<HTMLElement & { editor: Editor }>(".ProseMirror");
    expect(field).not.toBeNull();
    return field!;
  });
  await act(async () => {
    editor.view.focus();
    selectBars(editor);
  });
  return editor;
};

/** Each key comes in a task of its own. */
const type = async (editor: Editor, text: string) => {
  for (const character of text)
    // oxlint-disable-next-line no-await-in-loop -- one after the other
    await act(async () => typeText(editor, character));
};

const press = async (editor: Editor, key: string) => {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  await act(async () => editor.view.dom.dispatchEvent(event));
  return event;
};

const menu = () => document.querySelector<HTMLElement>("body > .fixed");
/** Waits until the menu shows a text: the answer to a search takes its time. */
const shows = async (text: string) => {
  for (let tries = 0; tries < 50; tries++) {
    if (menu()?.textContent?.includes(text)) return;
    // oxlint-disable-next-line no-await-in-loop -- one after the other
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)));
  }
  expect(menu()?.textContent).toContain(text);
};

const MENUS = [
  { name: "mention", typed: "@Ad", shown: "Ada Lovelace", second: "Ada Yonath", nothing: "@Zz", empty: "No results" },
  { name: "slash", typed: "/head", shown: "Heading 1", second: "Heading 2", nothing: "/zz", empty: "" },
  { name: "emoji", typed: ":smi", shown: ":smiley:", second: ":smile:", nothing: ":qq", empty: "No emojis found" },
];

describe.each(MENUS)("the $name menu", ({ typed, shown, second, nothing, empty }) => {
  it("leaves nothing on the page, however it was closed", async () => {
    const editor = await mount("description");
    const before = document.body.childElementCount;
    const [added, removed] = [vi.spyOn(document, "addEventListener"), vi.spyOn(document, "removeEventListener")];
    const listening = () => {
      const [on, off] = [added, removed].map(({ mock }) => mock.calls.filter(([event]) => event === "focusin").length);
      return on! - off!;
    };
    const closings = [
      () => press(editor, "Escape"),
      () => act(async () => void document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }))),
      () => press(editor, "Enter"),
      // the focus goes on to the next control
      async () => expect((await press(editor, "Tab")).defaultPrevented).toBe(false),
      () => act(async () => void editor.commands.clearContent()),
    ];
    for (const close of closings) {
      // oxlint-disable no-await-in-loop -- one after the other
      await act(async () => void editor.commands.clearContent());
      await type(editor, typed);
      await shows(shown);
      expect(listening()).toBe(1);
      await close();
      expect(listening()).toBe(0);
      expect(document.body.childElementCount).toBe(before);
      expect(editor.storage.utility.activeDropbarExtensions).toEqual([]);
      // oxlint-enable no-await-in-loop
    }
  });

  it("is closed when the focus goes on from the text, as to the command palette, but not when the window loses it", async () => {
    const editor = await mount("description");
    const elsewhere = document.body.appendChild(document.createElement("input"));
    await type(editor, typed);
    await shows(shown);
    await act(async () => void editor.view.dom.dispatchEvent(new FocusEvent("blur")));
    expect(menu(), "the window has lost it").not.toBeNull();
    await act(async () => menu()!.querySelector("button")!.focus());
    expect(menu(), "the list has it").not.toBeNull();
    await act(async () => editor.view.focus());
    expect(menu(), "the text has it again").not.toBeNull();
    // as Alt+F10 gives it to a handle of the table that the text is in
    const control = editor.view.dom.appendChild(document.createElement("button"));
    await act(async () => control.focus());
    expect(menu(), "a control in the text has it").not.toBeNull();
    // A dialog takes it when nothing has it: a press beside the rows, or in Safari on one of them, gives it to nothing.
    host.tabIndex = -1;
    await act(async () => host.focus());
    expect(menu(), "what is around the text has it").not.toBeNull();
    await act(async () => elsewhere.focus());
    expect(menu()).toBeNull();
    expect(editor.storage.utility.activeDropbarExtensions).toEqual([]);
  });

  it("has the arrows and Enter while it is open, and gives them back when it is closed", async () => {
    const editor = await mount("description");
    await type(editor, typed);
    await shows(shown);
    expect((await press(editor, "ArrowDown")).defaultPrevented).toBe(true);
    expect(menu()!.querySelector("button.bg-layer-1-hover, button.bg-layer-transparent-hover")?.textContent).toContain(
      second
    );
    expect((await press(editor, "Escape")).defaultPrevented).toBe(true);
    expect(menu()).toBeNull();
    for (const key of ["ArrowUp", "ArrowDown"])
      // oxlint-disable-next-line no-await-in-loop -- one after the other
      expect((await press(editor, key)).defaultPrevented, key).toBe(false);
    await press(editor, "Enter");
    expect(bare(editor.getHTML())).toBe(`<p>${typed}</p><p></p>`);
  });

  it("keeps Escape and Enter from what is around the text, until it is closed", async () => {
    const editor = await mount("description");
    const around = vi.fn();
    host.addEventListener("keydown", around);
    for (const key of ["Enter", "Escape"]) {
      // oxlint-disable no-await-in-loop -- one after the other
      await act(async () => void editor.commands.clearContent());
      await type(editor, typed);
      await shows(shown);
      await press(editor, key);
      expect(menu(), key).toBeNull();
      expect(around, key).not.toHaveBeenCalled();
      // oxlint-enable no-await-in-loop
    }
    await press(editor, "Escape");
    expect(around).toHaveBeenCalledOnce();
  });

  it("goes with the text while it is open only", async () => {
    const editor = await mount("description");
    await type(editor, typed);
    await shows(shown);
    const place = vi.spyOn(editor.view, "coordsAtPos");
    await act(async () => void window.dispatchEvent(new Event("resize")));
    expect(place).toHaveBeenCalled();
    await press(editor, "Escape");
    place.mockClear();
    await act(async () => void window.dispatchEvent(new Event("resize")));
    expect(place).not.toHaveBeenCalled();
  });

  it("leaves the keys to the text when it has nothing to choose", async () => {
    const editor = await mount("description");
    await type(editor, nothing);
    await shows(empty);
    for (const key of ["ArrowUp", "ArrowDown"])
      // oxlint-disable-next-line no-await-in-loop -- one after the other
      expect((await press(editor, key)).defaultPrevented, key).toBe(false);
    await press(editor, "Enter");
    expect(bare(editor.getHTML())).toBe(`<p>${nothing}</p><p></p>`);
    expect(menu()).toBeNull();
  });

  it.each([
    {
      block: "a cell",
      content: "<table><tbody><tr><td><p>a |</p></td></tr><tr><td><p>b</p></td></tr></tbody></table>",
    },
    { block: "a callout", content: '<div data-block-type="callout-component"><p>a |</p></div>' },
  ])("has the arrows before $block has them", async ({ content }) => {
    const editor = await mount("description", content);
    await type(editor, typed);
    await shows(shown);
    await press(editor, "ArrowDown");
    expect(editor.state.selection.$head.parent.textContent).toBe(`a ${typed}`);
    expect(menu()?.textContent).toContain(shown);
  });
});

describe("a text with an @ that is no mention", () => {
  // Nobody's name starts with a space.
  it.each([{ text: "meet @ 5pm tomorrow" }, { text: "at the end @ " }])("$text is one at once", async ({ text }) => {
    const comment = await mount("comment");
    await type(comment, text);
    expect(menu()).toBeNull();
    await press(comment, "Enter");
    expect(send).toHaveBeenCalledTimes(1);
    expect(comment.getText()).toBe(text);

    const description = await mount("description");
    await type(description, text);
    await press(description, "Enter");
    expect(bare(description.getHTML())).toBe(`<p>${text}</p><p></p>`);
  });

  // Whoever is looked for by a longer text was found by the start of it.
  it("is known to be one from the first answer without a name on", async () => {
    const editor = await mount("comment");
    await type(editor, "@her");
    await shows("No results");
    await type(editor, "e, see above");
    expect(menu()?.textContent).toBe("No results");
    await press(editor, "Enter");
    expect(send).toHaveBeenCalledTimes(1);
    expect(menu()).toBeNull();
    expect(search.mock.calls).toEqual([["her"]]);
  });
});

it("looks again for a name that is typed anew", async () => {
  const editor = await mount("comment");
  await type(editor, "@Adq");
  await shows("No results");
  await act(async () => void editor.commands.deleteRange({ from: 4, to: 5 }));
  await shows("Ada Lovelace");
  await press(editor, "Enter");
  expect(send).not.toHaveBeenCalled();
  expect(editor.getHTML()).toContain("mention-component");
});

it("does not go on showing who was found for less of a name", async () => {
  const editor = await mount("comment");
  await type(editor, "@Adq");
  await shows("No results");
  await act(async () => void editor.commands.deleteRange({ from: 4, to: 5 }));
  await shows("Ada Lovelace");
  await type(editor, "q");
  await shows("No results");
});

it("has no menu where nobody can be looked for", async () => {
  const editor = await mount("comment", "<p>|</p>", { ...mentionHandler, openSearch: undefined });
  await type(editor, "@Ad");
  expect(menu()).toBeNull();
  await press(editor, "Enter");
  expect(send).toHaveBeenCalledOnce();
});

it("does not send a comment while it still looks for the name", async () => {
  const editor = await mount("comment");
  await type(editor, "@Ad");
  expect(menu()?.textContent).toBe("Loading...");
  expect((await press(editor, "Enter")).defaultPrevented).toBe(true);
  expect(send).not.toHaveBeenCalled();
});

it("sends a comment that ends in a colon", async () => {
  const editor = await mount("comment");
  await type(editor, "as follows :");
  await press(editor, "Enter");
  expect(send).toHaveBeenCalledTimes(1);
});

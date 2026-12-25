/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiteTextEditorWithRef, RichTextEditorWithRef } from "@/components/editors";
import type { EditorRefApi } from "@/types";
import { getEditorMetaData, typeText } from "./editor-test-fixture";

// A plain image is an <img> that an API client wrote. The editor says it is unavailable and keeps it as it is; whoever
// opens the description must not have their browser ask for it, wherever its address points.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const ADDRESSES = ["/api/v0/workspace-invitations/1?token=1", "https://pictures.example/2.png"];
const CONTENT = `<p>before</p>${ADDRESSES.map((src) => `<img src="${src}">`).join("")}<p>after</p>`;

const noExtensionsDisabled: never[] = [];
const mentionHandler = { getMentionedEntityDetails: () => undefined, renderComponent: () => null };
const onChange = vi.fn<(json: object, html: string) => void>();
const ref = createRef<EditorRefApi>();
let host: HTMLElement;
let root: Root;
let asked: (string | null)[];

beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  onChange.mockClear();
  asked = [];
  // jsdom asks for no image. A browser does as soon as the script that gave an <img> its address is through, if the
  // element is the page's by then: whether it is in the page makes no difference.
  const createElement = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((name: string) => {
    const element = createElement(name);
    if (element instanceof HTMLImageElement)
      queueMicrotask(() => {
        if (element.ownerDocument === document) asked.push(element.getAttribute("src"));
      });
    return element;
  });
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

const sources = (html: string) =>
  [...new DOMParser().parseFromString(html, "text/html").querySelectorAll("img")].map((img) => img.getAttribute("src"));

describe.each(["description", "comment"])("the plain images of a %s", (kind) => {
  const open = async (initialValue: string, editable = true) => {
    const props = {
      ref,
      id: "editor",
      editable,
      disabledExtensions: noExtensionsDisabled,
      getEditorMetaData,
      initialValue,
      mentionHandler,
      onChange,
    };
    await act(async () =>
      root.render(
        kind === "comment" ? (
          <LiteTextEditorWithRef {...props} />
        ) : (
          <RichTextEditorWithRef {...props} bubbleMenuEnabled={false} />
        )
      )
    );
    const { editor } = await vi.waitFor(() => {
      const field = host.querySelector<HTMLElement & { editor: Editor }>(".ProseMirror");
      expect(field).not.toBeNull();
      return field!;
    });
    return editor;
  };

  /** What an event that carries data has been given, by type. */
  const carriedBy = async (type: "copy" | "dragstart", property: string, target: Element) => {
    const carried: Record<string, string> = {};
    const event = new Event(type, { bubbles: true, cancelable: true });
    const data = {
      files: [],
      clearData: () => {},
      setData: (format: string, text: string) => (carried[format] = text),
    };
    Object.defineProperty(event, property, { value: data });
    await act(async () => target.dispatchEvent(event));
    return carried;
  };

  it.each([true, false])("are not asked for when it is opened, editable: %s", async (editable) => {
    await open(CONTENT, editable);
    expect(host.textContent).toBe("beforeImage unavailableImage unavailableafter");
    expect(asked).toEqual([]);
  });

  it("are not asked for when it is edited, and are saved as they were", async () => {
    const editor = await open("<p></p>");
    await act(async () => ref.current!.setEditorValue(CONTENT));
    await act(async () => {
      editor.commands.focus("end");
      typeText(editor, "!");
    });
    expect(host.textContent).toBe("beforeImage unavailableImage unavailableafter!");
    expect(sources(onChange.mock.lastCall![1])).toEqual(ADDRESSES);
    expect(asked).toEqual([]);
  });

  it("are not asked for when they are copied, as text too, or dragged, and are carried along", async () => {
    const editor = await open("<p></p>");
    await act(async () => ref.current!.setEditorValue(CONTENT));
    expect(ref.current!.getMarkDown()).toContain("before");
    const dragged = await carriedBy("dragstart", "dataTransfer", editor.view.dom.querySelector("[draggable=true]")!);
    expect(sources(dragged["text/html"])).toEqual(ADDRESSES.slice(0, 1));
    await act(async () => editor.commands.selectAll());
    const copied = await carriedBy("copy", "clipboardData", editor.view.dom);
    expect(sources(copied["text/html"])).toEqual(ADDRESSES);
    expect(asked).toEqual([]);
  });

  it("are not asked for when it is closed", async () => {
    await open("<p></p>");
    await act(async () => ref.current!.setEditorValue(CONTENT));
    await act(async () => root.render(null));
    expect(host.textContent).toBe("");
    expect(asked).toEqual([]);
  });
});

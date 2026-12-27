// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
// What a host can tell of an editor, asked of the real ones and of their stand-in (fake-editor.tsx) alike. A row that
// turns red for the real one says that the editor's contract has changed: the stand-in, and what the tests that use it
// expect, must follow.
import { act, useLayoutEffect, type ComponentProps, type ComponentType, type RefObject } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EditorImages, EditorRefApi } from "@nerve/editor";
import { editorDOM } from "./fake-editor-dom";
import * as standIn from "./fake-editor";
import * as realLite from "./lite-text/editor-implementation";
import * as realRich from "./rich-text/editor-implementation";

vi.mock("@nerve/i18n", () => import("@/lib/fake-i18n"));
vi.mock("@/components/editor/use-editor-mention", () => ({
  useEditorMention: () => ({ fetchMentions: async () => ({ sections: [] }), mentionScope: "scope" }),
}));
vi.mock("@/hooks/store/use-member", () => ({ useMember: () => ({ getUserDetails: () => undefined }) }));
// one function for every render, as the hook gives: a new one builds the editor's ref again
const parse = vi.hoisted(() => ({ getEditorMetaData: () => ({ file_assets: [], user_mentions: [] }) }));
vi.mock("@/hooks/use-parse-editor-content", () => ({ useParseEditorContent: () => parse }));

type EditorProps = ComponentProps<typeof realLite.LiteTextEditor>;
type Editor = {
  Editor: ComponentType<EditorProps>;
  field: () => HTMLElement;
  shown: () => string;
  /** What the user types at the end of the content. */
  type: (words: string) => Promise<void>;
};
type RealField = HTMLElement & {
  editor: {
    commands: { insertContentAt(position: number, content: { type: "text"; text: string }): boolean };
    state: { doc: { content: { size: number } } };
  };
};
const textOf = (html: string) => new DOMParser().parseFromString(html, "text/html").body.textContent ?? "";
const tick = () => act(async () => void (await vi.advanceTimersByTimeAsync(50)));
const real = (component: unknown): Editor => {
  const field = () => host.querySelector<RealField>(".tiptap")!;
  return {
    Editor: component as Editor["Editor"],
    field,
    shown: () => field().textContent ?? "",
    type: (words) =>
      act(async () => {
        const { commands, state } = field().editor;
        commands.insertContentAt(state.doc.content.size - 1, { type: "text", text: words });
      }),
  };
};
const fake = (component: unknown): Editor => {
  const field = () => host.querySelector("textarea")!;
  return {
    Editor: component as Editor["Editor"],
    field,
    shown: () => textOf(field().value),
    type: (words) =>
      act(async () => {
        const html = field().value.replace(/(<\/p>)?$/, `${words}$1`);
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(field(), html);
        field().dispatchEvent(new Event("input", { bubbles: true }));
      }),
  };
};
const EDITORS = [
  { name: "the real lite editor", kind: "lite", ...real(realLite.LiteTextEditor) },
  { name: "the stand-in for lite", kind: "lite", ...fake(standIn.LiteTextEditor) },
  { name: "the real rich editor", kind: "rich", ...real(realRich.RichTextEditor) },
  { name: "the stand-in for rich", kind: "rich", ...fake(standIn.RichTextEditor) },
] as const;

const FILE = "33333333-3333-4333-8333-333333333333";
const body = (text: string) => `<p>${text}</p>`;
const imagesOf = (signal: AbortSignal) =>
  ({
    signal,
    read: () => ({ getSnapshot: () => ({ phase: "loading" }), subscribe: () => () => {}, dispose: () => {} }),
  }) as unknown as EditorImages;

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
/** What the host was told, in order, each with the number of the render whose callback it was. */
let told: string[];
let renders: number;
let ref: { current: EditorRefApi | null };
let committed: (EditorRefApi | null)[];
beforeEach(() => {
  vi.useFakeTimers();
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  editorDOM();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  told = [];
  renders = 0;
  ref = { current: null };
  committed = [];
});
afterEach(async () => {
  await act(async () => root.unmount());
  await tick();
  host.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe.each(EDITORS)("$name", ({ kind, Editor, field, shown, type }) => {
  function Host(props: Partial<EditorProps>) {
    const render = ++renders;
    useLayoutEffect(() => {
      committed.push(ref.current);
    });
    return (
      <Editor
        ref={ref as RefObject<EditorRefApi>}
        id="field"
        label="Text"
        workspaceSlug="ws"
        workspaceId="id-ws"
        editable
        initialValue={body("One")}
        onChange={(_json, html) => told.push(`change ${render}: ${textOf(html)}`)}
        onEnterKeyPress={(...args) => told.push(`enter ${render}: ${args.length} arguments`)}
        {...props}
      />
    );
  }
  const render = async (props: Partial<EditorProps> = {}) => {
    await act(async () => root.render(<Host {...props} />));
    await tick();
  };
  const press = (init: KeyboardEventInit & { keyCode?: number }) =>
    act(async () => {
      field().dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
    });
  const undo = () => press({ key: "z", keyCode: 90, ctrlKey: true });

  it("is built after the first commit, from the initial value, and only then has a ref", async () => {
    await render();
    expect(shown()).toBe("One");
    expect(committed[0]).toBeNull();
    expect(ref.current).not.toBeNull();
    expect(told).toEqual([]);
    await act(async () => root.render(null));
    expect(ref.current).toBeNull();
  });
  it("says what its text is, and follows another name, as in another language", async () => {
    await render();
    expect(field().ariaLabel).toBe("Text");
    await render({ label: "正文" });
    expect(field().ariaLabel).toBe("正文");
    await render({ label: "正文", editable: false });
    expect(field().ariaLabel).toBe("正文");
  });
  it("does not follow another initial value, until it is built again", async () => {
    await render();
    const [first, api] = [field(), ref.current];
    await render({ initialValue: body("Two") });
    expect(shown()).toBe("One");
    expect([field(), ref.current]).toEqual([first, api]);
    await render({ initialValue: body("Three"), editable: false });
    expect(shown()).toBe("Three");
    expect(field()).not.toBe(first);
    expect(ref.current).not.toBe(api);
    await render({ initialValue: body("Four"), editable: false, images: imagesOf(new AbortController().signal) });
    expect(shown()).toBe("Four");
    expect(told).toEqual([]);
  });
  it("tells its host when it is ready, the ref having it, and when it is gone", async () => {
    const handleEditorReady = (ready: boolean) =>
      told.push(ready ? `ready with ${ref.current ? "a" : "no"} ref` : "gone");
    await render({ handleEditorReady });
    expect(told).toEqual(["ready with a ref"]);
    await render({ handleEditorReady, editable: false });
    expect(told).toEqual(["ready with a ref", "gone", "ready with a ref"]);
    await act(async () => root.render(null));
    await tick();
    expect(told.slice(3)).toEqual(["gone"]);
  });
  it("is not ready when it is built again at once, as a form does that gets what it is built with one by one", async () => {
    const handleEditorReady = (ready: boolean) => told.push(ready ? "ready" : "gone");
    await act(async () => root.render(<Host handleEditorReady={handleEditorReady} autofocus editable={false} />));
    const first = field();
    await act(async () => root.render(<Host handleEditorReady={handleEditorReady} autofocus />));
    expect(field()).not.toBe(first);
    expect(told).toEqual(["gone"]);
    await tick();
    expect(told).toEqual(["gone", "ready"]);
    expect(document.activeElement).toBe(field());
  });
  it("tells what the user types to the last render's callback", async () => {
    await render();
    await render();
    await type(" more");
    expect(shown()).toBe("One more");
    expect(told).toEqual([`change ${renders}: One more`]);
  });
  it("shows a value that is set, telling of it only when asked to", async () => {
    await render();
    await act(async () => ref.current!.setEditorValue(body("Set")));
    expect(shown()).toBe("Set");
    await act(async () => ref.current!.setEditorValue(body("Quiet"), false));
    expect(shown()).toBe("Quiet");
    expect(told).toEqual([]);
    await act(async () => ref.current!.setEditorValue(body("Told"), true));
    expect(told).toEqual([`change ${renders}: Told`]);
  });
  it("is emptied without telling of it", async () => {
    await render();
    await act(async () => ref.current!.clearEditor());
    expect(shown()).toBe("");
    expect(told).toEqual([]);
    await type("Again");
    expect(told).toEqual([`change ${renders}: Again`]);
  });
  it("is ready to be discarded unless an image of its content lacks its file", async () => {
    const ready = () => ref.current!.isEditorReadyToDiscard();
    await render({ initialValue: `${body("One")}<image-component id="two"></image-component>` });
    expect(ready()).toBe(false);
    await act(async () =>
      ref.current!.setEditorValue(`${body("One")}<image-component id="two" src="${FILE}"></image-component>`)
    );
    expect(ready()).toBe(true);
    await act(async () => ref.current!.setEditorValue('<image-component id="two" src="elsewhere"></image-component>'));
    expect(ready()).toBe(false);
    await act(async () => ref.current!.clearEditor());
    expect(ready()).toBe(true);
  });
  it("tells the HTML it was given, to the letter, once its content is that again", async () => {
    // a paragraph as an API client writes it: the editor would give it a class
    const onChange: EditorProps["onChange"] = (_json, html) => told.push(html);
    await render({ onChange });
    await type(" more");
    await undo();
    expect(told.at(-1)).toBe(body("One"));
    await act(async () => ref.current!.setEditorValue(body("Set")));
    await type(" more");
    await undo();
    expect(told.at(-1)).toBe(body("Set"));
    await act(async () => ref.current!.clearEditor());
    await type("more");
    await undo();
    expect(told.at(-1)).toBe(body(""));
    expect(told).toHaveLength(6);
  });
  it(`calls ${kind === "lite" ? "the last render's callback for Enter alone" : "nothing for Enter"}`, async () => {
    await render();
    await render();
    await press({ key: "Enter", keyCode: 13, isComposing: true });
    await press({ key: "Enter", keyCode: 229 });
    await press({ key: "Enter", keyCode: 13, shiftKey: true });
    await press({ key: "Enter", keyCode: 13, ctrlKey: true });
    expect(told.filter((entry) => entry.startsWith("enter"))).toEqual([]);
    await press({ key: "Enter", keyCode: 13 });
    expect(told.filter((entry) => entry.startsWith("enter"))).toEqual(
      kind === "lite" ? [`enter ${renders}: 0 arguments`] : []
    );
  });
  it("takes back what was typed, telling of it, but nothing from before a value that was set", async () => {
    await render();
    await undo();
    expect(told).toEqual([]);
    await type(" more");
    await undo();
    expect(shown()).toBe("One");
    await press({ key: "z", keyCode: 90, ctrlKey: true, shiftKey: true });
    expect(shown()).toBe("One more");
    expect(told).toEqual(["One more", "One", "One more"].map((text) => `change ${renders}: ${text}`));
    await act(async () => ref.current!.setEditorValue(body("Set")));
    await undo();
    await act(async () => ref.current!.undo());
    expect(shown()).toBe("Set");
    await act(async () => ref.current!.redo());
    expect(shown()).toBe("Set");
    expect(told).toHaveLength(3);
  });
  it("takes back nothing from before it was emptied", async () => {
    await render();
    await type(" more");
    await act(async () => ref.current!.clearEditor());
    await undo();
    await act(async () => ref.current!.undo());
    expect(shown()).toBe("");
    await act(async () => ref.current!.redo());
    expect(shown()).toBe("");
    expect(told).toEqual([`change ${renders}: One more`]);
  });
  it("has the focus when it is given, or asked for as it is built, and not for a value that is set", async () => {
    await render();
    await act(async () => ref.current!.setEditorValue(body("Set")));
    await tick();
    expect(document.activeElement).toBe(document.body);
    await act(async () => ref.current!.focus("end"));
    await tick();
    expect(document.activeElement).toBe(field());
    await act(async () => ref.current!.setEditorValue(body("Set again")));
    await tick();
    expect(document.activeElement).toBe(field());
    await act(async () => root.render(null));
    await render({ autofocus: true });
    expect(document.activeElement).toBe(field());
  });
  it("carries the attributes its host gives the field, those of the last render", async () => {
    await render({ editorProps: { attributes: { role: "textbox", "aria-invalid": "false" } } });
    const first = field();
    await render({ editorProps: { attributes: { role: "textbox", "aria-invalid": "true" } } });
    expect(field()).toBe(first);
    expect([field().getAttribute("role"), field().getAttribute("aria-invalid")]).toEqual(["textbox", "true"]);
  });
  it("gives its content as Markdown", async () => {
    await render({ initialValue: "<h1>Title</h1><p><strong>bold</strong></p>" });
    expect(ref.current!.getMarkDown().trim()).toBe("# Title\n\n**bold**");
  });
});

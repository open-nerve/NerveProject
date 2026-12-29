// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import type { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { CellSelection, tableEditingKey } from "@tiptap/pm/tables";
import type { EditorView } from "@tiptap/pm/view";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bare, createEditor, destroyEditors, tableRows } from "../editor-test-fixture";

// The browser has its caret where the user has clicked, or where an arrow key has led, before it says so. A page that was
// busy hands over what the user does next right behind, and that is for where the caret is.

afterEach(destroyEditors);

const IMAGE = "11111111-1111-4111-8111-111111111111";
const TABLE = "<table><tbody><tr><td><p>one</p></td><td><p>two</p></td></tr></tbody></table>";

const placeOf = ({ state: { doc } }: Editor, text: string) => {
  let at = -1;
  doc.descendants((node, pos) => void (node.isText && node.text === text && (at = pos)));
  return at;
};

/** An editor with the focus, that knows of the selection from one place to the other, or of the two cells. */
const focused = async (content: string, from: string, to?: string) => {
  const editor = await createEditor({ content });
  const [start, end] = [placeOf(editor, from), placeOf(editor, to ?? from)];
  editor.view.focus();
  if (to) {
    const cell = (pos: number) => editor.state.doc.resolve(editor.state.doc.resolve(pos).before(-1));
    editor.view.dispatch(editor.state.tr.setSelection(new CellSelection(cell(start), cell(end))));
  } else editor.commands.setTextSelection({ from: start, to: start + 1 });
  return editor;
};

/** The browser's own caret, behind the first letter of a text. It has not said yet that it is there. */
const browserGoesTo = (editor: Editor, text: string) => {
  const { node } = editor.view.domAtPos(placeOf(editor, text) + 1);
  document.getSelection()!.collapse(node, 1);
};

const press = ({ view }: Editor, key: string, init: KeyboardEventInit = {}) =>
  view.dom.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));

/** On what is around the text, such as a button of the toolbar, which takes the focus from the text as it is pressed. */
const mouseBeside = (type: string) => document.body.dispatchEvent(new MouseEvent(type, { bubbles: true }));

describe("a key right behind a click", () => {
  it("leaves the table that the caret was in alone, and the text by a Tab", async () => {
    const editor = await focused(`${TABLE}<p>end</p>`, "two");
    browserGoesTo(editor, "end");
    expect(press(editor, "Tab"), "it is the browser's").toBe(true);
    expect(editor.view.dom.querySelectorAll("tr")).toHaveLength(1);
    expect(editor.state.selection.$from.parent.textContent).toBe("end");
  });

  it("takes nothing away that was selected before", async () => {
    const editor = await focused("<p>first</p><p>end</p>", "first");
    browserGoesTo(editor, "end");
    press(editor, "Backspace", { keyCode: 8 });
    // the browser deletes the letter before its caret
    expect(bare(editor.getHTML())).toBe("<p>first</p><p>end</p>");
    expect(editor.state.selection.empty).toBe(true);
  });

  it("empties no cells that were selected before", async () => {
    const editor = await focused(`${TABLE}<p>end</p>`, "one", "two");
    browserGoesTo(editor, "end");
    press(editor, "Backspace", { keyCode: 8 });
    expect(tableRows(editor)).toEqual(["one two"]);
  });

  it("breaks the line that the caret is in", async () => {
    const editor = await focused("<p>first</p><p>end</p>", "first");
    browserGoesTo(editor, "end");
    press(editor, "Enter");
    expect(bare(editor.getHTML())).toBe("<p>first</p><p>e</p><p>nd</p>");
  });

  it("is left to an input method while that composes", async () => {
    const editor = await focused("<p>first</p><p>end</p>", "first");
    const before = editor.state.selection;
    browserGoesTo(editor, "end");
    press(editor, "Enter", { isComposing: true, keyCode: 229 });
    expect(editor.state.selection.eq(before)).toBe(true);
  });
});

describe("the mouse on what is around the text", () => {
  it("is pressed for where a click or an arrow key has led, not for what was selected before", async () => {
    const editor = await focused("<p>first</p><p>end</p>", "first");
    browserGoesTo(editor, "end");
    mouseBeside("mousedown");
    editor.commands.toggleBold();
    expect(bare(editor.getHTML())).toBe("<p>first</p><p>end</p>");
  });

  it("is heard of before what it is pressed on, which may keep it from the page", async () => {
    const editor = await focused("<p>first</p><p>end</p>", "first");
    browserGoesTo(editor, "end");
    const button = document.body.appendChild(document.createElement("button"));
    button.addEventListener("mousedown", (event) => event.stopPropagation());
    button.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    button.remove();
    expect(editor.state.selection.$from.parent.textContent).toBe("end");
  });

  it("is let go there behind a drag over cells, which stay selected", async () => {
    const editor = await focused(`${TABLE}<p>end</p>`, "one", "two");
    const { view } = editor;
    // jsdom has no layout
    vi.spyOn(view, "posAtCoords").mockReturnValue(null);
    view.dom.querySelector("td")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
    view.dispatch(view.state.tr.setMeta(tableEditingKey, placeOf(editor, "one") - 2));
    // the browser selects the text that the mouse is over
    browserGoesTo(editor, "two");
    mouseBeside("mouseup");
    expect(tableEditingKey.getState(view.state), "the drag is over").toBeNull();
    press(editor, "Backspace", { keyCode: 8 });
    expect(tableRows(editor)).toEqual(["_ _"]);
  });

  it("tells each of the editors on a page of its own caret alone", async () => {
    const other = await focused("<p>other</p>", "other");
    const before = other.state.selection;
    const editor = await focused("<p>first</p><p>end</p>", "first");
    browserGoesTo(editor, "end");
    mouseBeside("mousedown");
    expect(editor.state.selection.$from.parent.textContent).toBe("end");
    expect(other.state.selection.eq(before)).toBe(true);
  });

  it("is nothing to an editor that is gone", async () => {
    const editor = await focused("<p>first</p>", "first");
    const { domObserver } = editor.view as EditorView & { domObserver: { flush: () => void } };
    const look = vi.spyOn(domObserver, "flush");
    const isIn = vi.spyOn(editor.view.dom, "contains");
    const use = () => ["pointerdown", "mousedown", "mouseup"].forEach(mouseBeside);
    use();
    expect(look).toHaveBeenCalledTimes(2);
    expect(isIn).toHaveBeenCalledOnce();
    editor.destroy();
    look.mockClear();
    isIn.mockClear();
    use();
    expect(look).not.toHaveBeenCalled();
    expect(isIn).not.toHaveBeenCalled();
  });
});

const textOf = (editor: Editor, text: string) => editor.view.domAtPos(placeOf(editor, text) + 1).node;

/** Gives the text the focus, and has the browser's caret, or its selection, at a place by then. */
const giveFocus = async ({ view }: Editor, node: Node, from = 0, to = from) => {
  // jsdom has one of its own by then
  const place = () => document.getSelection()!.setBaseAndExtent(node, from, node, to);
  view.dom.addEventListener("focus", place, { once: true });
  view.dom.focus();
  await Promise.resolve();
  // what the page hears next may be long after: it is busy with what has closed
  vi.useFakeTimers({ now: Date.now() + 1000, toFake: ["Date"] });
  document.dispatchEvent(new Event("selectionchange"));
};

/** Leaves the text for a field, and comes back to it with the browser's caret, or its selection, at a place. */
const comeBack = async (editor: Editor, node: Node, from = 0, to = from) => {
  const field = document.body.appendChild(document.createElement("input"));
  field.focus();
  await giveFocus(editor, node, from, to);
  field.remove();
};

/** Counts what has the page scroll to the caret from now on, once it has been drawn again. */
const scrollsOf = (editor: Editor) => {
  let scrolls = 0;
  editor.on("transaction", ({ transaction }) => void (transaction.scrolledIntoView && scrolls++));
  return () => new Promise<number>((resolve) => requestAnimationFrame(() => resolve(scrolls)));
};

const pointAt = (element: Element) => element.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));

describe("the focus that comes to the text", () => {
  afterEach(() => void vi.useRealTimers());

  it("finds the caret where it was left, though the browser puts its own at the start", async () => {
    const editor = await focused("<p>first</p><p>end</p>", "end");
    const before = editor.state.selection;
    const scrolls = scrollsOf(editor);
    await comeBack(editor, textOf(editor, "first"));
    expect(editor.state.selection.eq(before)).toBe(true);
    expect(await scrolls(), "it is in sight again").toBe(1);
    press(editor, "Enter");
    expect(bare(editor.getHTML())).toBe("<p>first</p><p></p><p>nd</p>");
  });

  it("finds what was selected, from the start on as well", async () => {
    const editor = await focused("<p>first</p><p>end</p>", "first");
    await comeBack(editor, textOf(editor, "first"));
    expect(editor.state.selection).toMatchObject({ from: 1, to: 2 });
  });

  it("finds the cells that were selected", async () => {
    const editor = await focused(`<p>first</p>${TABLE}`, "one", "two");
    await comeBack(editor, textOf(editor, "first"));
    press(editor, "Backspace", { keyCode: 8 });
    expect(tableRows(editor)).toEqual(["_ _"]);
  });

  it("finds a place in what the text has become in the meantime", async () => {
    const editor = await focused("<p>first</p><p>end</p>", "end");
    editor.view.dom.blur();
    editor.commands.setContent("<p>new</p><p>text</p>");
    const { selection } = editor.state;
    expect(selection.from).toBeGreaterThan(1);
    await comeBack(editor, textOf(editor, "new"));
    expect(editor.state.selection.eq(selection)).toBe(true);
  });

  it("selects no image at the start of a text that nobody has been in", async () => {
    const editor = await createEditor({ content: `<image-component src="${IMAGE}"></image-component><p>text</p>` });
    expect(editor.state.selection).toBeInstanceOf(NodeSelection);
    await comeBack(editor, textOf(editor, "text"));
    expect(editor.state.selection).toMatchObject({ from: 2, empty: true });
  });

  it("goes where the browser says if that is not the start, or if it says so later, as at a press of the mouse", async () => {
    const editor = await focused("<p>first</p><p>end</p>", "end");
    await comeBack(editor, textOf(editor, "first"), 3);
    expect(editor.state.selection.from).toBe(4);
    // a word that is found on the page
    await comeBack(editor, textOf(editor, "first"), 0, 5);
    expect(editor.state.selection).toMatchObject({ from: 1, to: 6 });
    const beside = document.body.appendChild(document.createElement("p"));
    await comeBack(editor, beside);
    expect(document.getSelection()!.anchorNode).toBe(beside);
    browserGoesTo(editor, "end");
    press(editor, "Enter");
    expect(bare(editor.getHTML())).toBe("<p>first</p><p>e</p><p>nd</p>");
    beside.remove();
  });

  it("leaves the caret to the press in the text that gives it, though the browser has its last at the start still", async () => {
    const editor = await focused("<p>first</p><p>end</p>", "end");
    const { selection } = editor.state;
    const button = document.body.appendChild(document.createElement("button"));
    const line = editor.view.dom.querySelector("p")!;

    // one before the focus went is over
    pointAt(line);
    button.focus();
    await giveFocus(editor, textOf(editor, "first"));
    expect(editor.state.selection.eq(selection)).toBe(true);
    // as is one before another, on what closes what lies over the text
    button.focus();
    pointAt(line);
    pointAt(button);
    await giveFocus(editor, textOf(editor, "first"));
    expect(editor.state.selection.eq(selection)).toBe(true);

    button.focus();
    const scrolls = scrollsOf(editor);
    pointAt(line);
    await giveFocus(editor, textOf(editor, "first"));
    expect(editor.state.selection.from).toBe(1);
    expect(await scrolls()).toBe(0);
    button.remove();
  });

  it("moves no page under a press that was made before the page heard of the focus", async () => {
    const editor = await focused("<p>first</p><p>end</p>", "end");
    const scrolls = scrollsOf(editor);
    await comeBack(editor, textOf(editor, "first"));
    pointAt(editor.view.dom);
    expect(await scrolls()).toBe(0);
  });

  it("moves none for a text that it has left again, or that is gone", async () => {
    const editor = await focused("<p>first</p><p>end</p>", "end");
    const scrolls = scrollsOf(editor);
    await comeBack(editor, textOf(editor, "first"));
    editor.view.dom.blur();
    expect(await scrolls()).toBe(0);
    await comeBack(editor, textOf(editor, "first"));
    editor.destroy();
    expect(await scrolls()).toBe(0);
  });

  it("scrolls to no caret that is where it was left, as behind an image at the start", async () => {
    const editor = await createEditor({ content: `<image-component src="${IMAGE}"></image-component><p>text</p>` });
    editor.commands.setTextSelection(2);
    const scrolls = scrollsOf(editor);
    await comeBack(editor, textOf(editor, "text"));
    expect(editor.state.selection).toMatchObject({ from: 2, empty: true });
    expect(await scrolls()).toBe(0);
  });

  it("changes nothing as the window has it again, which the text has never lost", async () => {
    const editor = await focused("<p>first</p><p>end</p>", "end");
    const scrolls = scrollsOf(editor);
    const { dom } = editor.view;
    dom.dispatchEvent(new FocusEvent("blur"));
    expect(document.activeElement).toBe(dom);
    document.getSelection()!.collapse(textOf(editor, "first"), 0);
    dom.dispatchEvent(new FocusEvent("focus"));
    await Promise.resolve();
    expect(document.getSelection()!.anchorNode).toBe(textOf(editor, "first"));
    expect(await scrolls()).toBe(0);
    // it does leave the text later
    editor.commands.setTextSelection(placeOf(editor, "end"));
    const { selection } = editor.state;
    await comeBack(editor, textOf(editor, "first"));
    expect(editor.state.selection.eq(selection)).toBe(true);
  });

  it("may have gone on by then, or the text may", async () => {
    const editor = await focused("<p>first</p><p>end</p>", "end");
    const button = document.body.appendChild(document.createElement("button"));
    button.focus();
    editor.view.dom.focus();
    button.focus();
    // a browser leaves it in the text
    document.getSelection()!.collapse(textOf(editor, "first"), 0);
    await Promise.resolve();
    expect(document.activeElement).toBe(button);
    editor.view.dom.focus();
    editor.destroy();
    await Promise.resolve();
    button.remove();
  });
});

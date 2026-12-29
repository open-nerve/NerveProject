/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Editor } from "@tiptap/core";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LiteTextEditorWithRef, RichTextEditorWithRef } from "@/components/editors";
import { ADA, bare, getEditorMetaData, tableRows, typeText } from "../editor-test-fixture";
import { fakeEditorImages, SOURCE_IMAGE } from "../fake-editor-images";

// The Tab key leaves a text that is edited in one press, whatever controls the blocks in it have. Alt-F10 goes to those of
// the block with the caret, and what each does can be done by the keyboard alone.

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const noExtensionsDisabled: never[] = [];
const mentionHandler = {
  getMentionedEntityDetails: () => ({ display_name: ADA.display_name }),
  renderComponent: ({ tabIndex }: { tabIndex?: number }) => (
    <a href={ADA.url} tabIndex={tabIndex}>
      @Ada
    </a>
  ),
};

let host: HTMLElement;
let root: Root;
let images: ReturnType<typeof fakeEditorImages>;
beforeEach(() => {
  images = fakeEditorImages();
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const open = async (content: string, editable = true, dragDropEnabled = true) => {
  await act(async () =>
    root.render(
      <RichTextEditorWithRef
        id="controls"
        editable={editable}
        disabledExtensions={noExtensionsDisabled}
        dragDropEnabled={dragDropEnabled}
        label="Text"
        images={images.images}
        getEditorMetaData={getEditorMetaData}
        initialValue={content}
        mentionHandler={mentionHandler}
      />
    )
  );
  // the tables get their buttons one task later
  await act(async () => new Promise((resolve) => setTimeout(resolve)));
  return host.querySelector<HTMLElement & { editor: Editor }>(".ProseMirror")!.editor;
};

/** Puts the caret behind the first letter of a text, in an editor that has the focus. */
const caretIn = async ({ state, view }: Editor, text: string) => {
  let at = -1;
  state.doc.descendants((node, pos) => {
    if (node.isText && node.text === text) at = pos + 1;
  });
  await act(async () => {
    view.focus();
    view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, at)));
  });
};

const select = ({ state, view }: Editor, name: string) =>
  act(async () => {
    let at = -1;
    state.doc.descendants((node, pos) => {
      if (node.type.name === name) at = pos;
    });
    view.focus();
    view.dispatch(state.tr.setSelection(NodeSelection.create(state.doc, at)));
  });

const PRESSED: Partial<Record<string, string>> = { Enter: "button, a", " ": "button, input" };

/** Presses keys on what has the focus, one after the other. A browser clicks on a control by some of them. */
const press = async (...keys: string[]) => {
  let isLeft = true;
  for (const pressed of keys) {
    const [key, held] = [pressed.split("+").at(-1)!, pressed.split("+").slice(0, -1)];
    const target = document.activeElement as HTMLElement;
    // oxlint-disable-next-line no-await-in-loop -- one after the other
    await act(async () => {
      const init = {
        key,
        bubbles: true,
        cancelable: true,
        altKey: held.includes("Alt"),
        shiftKey: held.includes("Shift"),
        ctrlKey: held.includes("Control"),
        metaKey: held.includes("Meta"),
      };
      isLeft = target.dispatchEvent(new KeyboardEvent("keydown", init));
      if (isLeft && PRESSED[key] && target.matches(PRESSED[key])) target.click();
    });
    // TipTap gives the text the focus one frame later
    // oxlint-disable-next-line no-await-in-loop -- one after the other
    await act(async () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  }
  return isLeft;
};

/** What has the focus: "the text", or the name of a control. */
const focused = () => {
  const { activeElement } = document;
  if (activeElement === host.querySelector(".ProseMirror")) return "the text";
  if (activeElement === document.body) return "nothing";
  return activeElement?.getAttribute("aria-label") ?? activeElement?.textContent;
};

/** The controls that a key goes through, from the one that has the focus until that has it again. */
const walk = async (key: string) => {
  const names = [focused()];
  do {
    // oxlint-disable-next-line no-await-in-loop -- one after the other
    await press(key);
    names.push(focused());
  } while (names.at(-1) !== names[0] && names.length < 20);
  return names.slice(0, -1);
};

const IMAGE = `<image-component src="${SOURCE_IMAGE}"></image-component>`;
const task = (says: string, more = "") =>
  `<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>${says}</p>${more}</li></ul>`;
const callout = (content: string) => `<div data-block-type="callout-component">${content}</div>`;
const CODE = "<pre><code>code</code></pre>";
/** A table of the rows, with a letter in each cell. */
const grid = (...rows: string[]) =>
  `<table><tbody>${rows
    .map((row) => `<tr>${[...row].map((cell) => `<td><p>${cell}</p></td>`).join("")}</tr>`)
    .join("")}</tbody></table>`;
const TABLE = grid("abc", "def");
const PERSON = `<p><mention-component entity_name="user_mention" entity_identifier="${ADA.id}"></mention-component>person</p>`;
const EVERY_KIND = [
  task("task"),
  callout("<p>note</p>"),
  CODE,
  TABLE,
  IMAGE,
  "<image-component></image-component>",
  PERSON,
];

/** Where the cells of the tables are. */
const cellsOf = ({ state: { doc } }: Editor) => {
  const at: number[] = [];
  doc.descendants(({ type }, pos) => void (type.name === "tableCell" && at.push(pos)));
  return at;
};

/** What can be chosen from the menu that is open. */
const items = () => [...document.querySelectorAll('[role="dialog"] button')];
const nameOf = (item: Element) => item.getAttribute("aria-label") ?? item.textContent!;

describe("the Tab key", () => {
  /** What it stops at in the editor, apart from the text itself. */
  const stops = () =>
    [...host.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, [tabindex]")]
      .filter((element) => element.tabIndex >= 0 && !element.matches(":disabled, [hidden], .ProseMirror"))
      .map((element) => element.getAttribute("aria-label") ?? element.textContent)
      // which is behind the text
      .filter((name) => name !== "Continue writing");

  it("stops at no control in a text that is edited, whatever is opened there", async () => {
    const editor = await open(EVERY_KIND.join(""));
    await caretIn(editor, "e");
    // else there would be none to look at
    expect(host.querySelectorAll('[tabindex="-2"]').length).toBeGreaterThan(12);
    expect(stops()).toEqual([]);
    await caretIn(editor, "note");
    await press("Alt+F10", "Tab", "Enter");
    expect(host.querySelector('[aria-label^="Background color"]')).not.toBeNull();
    await act(async () => host.querySelector<HTMLElement>('[aria-label="Align image"]')!.click());
    expect(host.querySelector('[aria-label="Align center"]')).not.toBeNull();
    expect(stops()).toEqual([]);
  });

  it("stops at an upload that failed, and at an image that cannot be read, in a text that is only read", async () => {
    images.publish({ phase: "error", i18n_message: "content_files.image.unavailable" });
    await open(IMAGE);
    expect(stops()).toEqual([]);
    await open(IMAGE, false);
    expect(stops()).toEqual(["Retry"]);
  });

  it("stops at what a reader can use", async () => {
    await open(EVERY_KIND.join(""), false);
    expect(stops()).toEqual([
      "Task item checkbox for task",
      "Copy code",
      "Download image",
      "View image in full screen",
      "@Ada",
    ]);
  });
});

describe("Alt-F10", () => {
  const ACTIONS = "Block actions";
  const TABLE_CONTROLS = ["Table row options", "Table column options", "Insert columns", "Insert rows"];
  it.each([
    { kind: "a paragraph", content: "<p>x</p>", caret: "x", controls: [] },
    { kind: "a task", content: task("x"), caret: "x", controls: ["Task item checkbox for x"] },
    { kind: "a callout", content: callout("<p>x</p>"), caret: "x", controls: ["Callout icon", "Color"] },
    { kind: "code", content: "<pre><code>x</code></pre>", caret: "x", controls: ["Copy code"] },
    { kind: "a cell in the middle", content: TABLE, caret: "e", controls: TABLE_CONTROLS },
    { kind: "a text with a person", content: PERSON, caret: "person", controls: ["@Ada"] },
    {
      kind: "a task in a task in a callout, the innermost first",
      content: callout(task("outer", task("inner"))),
      caret: "inner",
      controls: ["Task item checkbox for inner", "Task item checkbox for outerinner", "Callout icon", "Color"],
    },
    {
      kind: "code in a callout",
      content: callout(`<p>a</p><pre><code>x</code></pre>`),
      caret: "x",
      controls: ["Copy code", "Callout icon", "Color"],
    },
  ])("goes to the controls of $kind, and both ways through them", async ({ content, caret, controls }) => {
    const editor = await open(`${EVERY_KIND.join("")}${content}`);
    await caretIn(editor, caret);
    const before = editor.state.selection;
    const all = [...controls, ACTIONS];
    expect(await press("Alt+F10")).toBe(false);
    expect(await walk("Tab")).toEqual(all);
    expect(await walk("ArrowRight")).toEqual(all);
    expect(await walk("ArrowDown")).toEqual(all);
    const back = [all[0], ...all.slice(1).toReversed()];
    expect(await walk("Shift+Tab")).toEqual(back);
    expect(await walk("ArrowLeft")).toEqual(back);
    expect(await walk("ArrowUp")).toEqual(back);
    await press("Tab", "Escape");
    expect(focused()).toBe("the text");
    expect(editor.state.selection.eq(before)).toBe(true);
  });

  it("goes to the handles of the row and the column that the caret is in", async () => {
    await caretIn(await open(TABLE), "f");
    await press("Alt+F10");
    expect(document.activeElement!.closest("tr")).toBe(host.querySelectorAll("tr")[1]);
    await press("Tab");
    expect(document.activeElement!.closest("td")).toBe(host.querySelectorAll("td")[2]);
  });

  it("goes to the controls of a selected image", async () => {
    const editor = await open(`<p>x</p>${IMAGE}`);
    await select(editor, "imageComponent");
    await press("Alt+F10");
    expect(await walk("Tab")).toEqual([
      "Download image",
      "Align image",
      "View image in full screen",
      "Resize image",
      ACTIONS,
    ]);
  });

  it("does nothing with all of the text selected, which is no block", async () => {
    const editor = await open(callout("<p>x</p>"));
    await caretIn(editor, "x");
    await act(async () => void editor.commands.selectAll());
    await press("Alt+F10");
    expect(focused()).toBe("the text");
  });

  it("does nothing where the block has no control, and none for a reader", async () => {
    const editor = await open("<p>x</p>", true, false);
    await caretIn(editor, "x");
    await press("Alt+F10");
    expect(focused()).toBe("the text");
    const read = await open(task("x"), false);
    read.view.dom.tabIndex = 0;
    read.view.dom.focus();
    await press("Alt+F10");
    expect(focused()).toBe("the text");
  });
});

describe("by the keyboard alone", () => {
  /** Goes to the controls of the block with a text, and through them to the one of a name. */
  const goTo = async (content: string, caret: string, name: string) => {
    const editor = await open(content);
    await caretIn(editor, caret);
    await press("Alt+F10");
    while (focused() !== name) {
      const before = focused();
      // oxlint-disable-next-line no-await-in-loop -- one after the other
      await press("Tab");
      if (focused() === before) throw new Error(`No ${name} behind ${before}`);
    }
    return { editor, before: editor.state.selection };
  };
  /** Goes on to the button of a name in what has been opened, which has a Tab order of its own. */
  const choose = async (name: string) => {
    const button = [...document.querySelectorAll<HTMLElement>("body > div button")].find(
      (one) => !host.contains(one) && (one.getAttribute("aria-label") ?? one.textContent) === name
    )!;
    await act(async () => button.focus());
    await press("Enter");
  };

  // To a browser, an Enter on a checkbox submits the form around the editor. On any other control it presses that.
  it.each([" ", "Enter", "Shift+Enter", "Control+Enter", "Meta+Enter"])(
    "a task is done by '%s', with the caret where it was in it",
    async (key) => {
      const { editor, before } = await goTo(task("says"), "says", "Task item checkbox for says");
      await press("x");
      expect(editor.getHTML()).toContain('data-checked="false"');
      const isLeft = await press(key);
      expect(isLeft, "to the browser").toBe(key === " ");
      expect(editor.getHTML()).toContain('data-checked="true"');
      expect(editor.state.doc.textContent).toBe("says");
      expect(editor.state.doc.childCount).toBe(1);
      expect(focused()).toBe("the text");
      expect(editor.state.selection.eq(before)).toBe(true);
    }
  );

  it("a callout gets another color, or none is chosen", async () => {
    const { editor, before } = await goTo(callout("<p>n</p>"), "n", "Color");
    await press("Enter", "Tab");
    const choice = focused();
    expect(choice).toMatch(/^Background color/);
    await press("Escape");
    expect(focused()).toBe("Color");
    expect(host.querySelector(`[aria-label="${choice}"]`)).toBeNull();
    await press("Enter", "Tab", "Enter");
    expect(editor.getHTML()).toMatch(/data-background="\w+"/);
    // the choice is gone, and with it what had the focus
    expect(focused()).toBe("the text");
    expect(editor.state.selection.eq(before)).toBe(true);
  });

  // A dialog takes the focus that is lost in it (keepFocusIn, @nerve/ui).
  it.each([
    { does: "a callout gets another color", content: callout("<p>n</p>"), keys: ["Tab", "Enter", "Tab", "Enter"] },
    { does: "an image is put in the middle", content: IMAGE, keys: ["Tab", "Enter", "Tab", "Tab", "Enter"] },
  ])("$does in a dialog, which leaves the focus to the text", async ({ content, keys }) => {
    host.tabIndex = -1;
    const taking = new MutationObserver(() => {
      if (document.activeElement === document.body) host.focus();
    });
    taking.observe(host, { childList: true, subtree: true });
    const editor = await open(content);
    if (content === IMAGE) await select(editor, "imageComponent");
    else await caretIn(editor, "n");
    const { from } = editor.state.selection;
    await press("Alt+F10", ...keys);
    taking.disconnect();
    expect(editor.getHTML()).toMatch(content === IMAGE ? /alignment="center"/ : /data-background="\w+"/);
    expect(focused()).toBe("the text");
    expect(editor.state.selection.from).toBe(from);
  });

  it("the icons of a callout open, can be gone through, and close", async () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      }
    );
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    await goTo(callout("<p>n</p>"), "n", "Callout icon");
    await press("Enter");
    expect(document.activeElement!.closest('[data-slot="popover-content"]')).not.toBeNull();
    // The list of emojis listens on the document for the keys that go through it. A letter is the search's alone.
    const heard: string[] = [];
    const hear = ({ key }: KeyboardEvent) => void heard.push(key);
    document.addEventListener("keydown", hear);
    for (const key of ["ArrowDown", "ArrowRight", "Enter", "x"])
      document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    document.removeEventListener("keydown", hear);
    expect(heard).toEqual(["ArrowDown", "ArrowRight", "Enter"]);
    await press("Escape");
    expect(focused()).toBe("Callout icon");
  });

  it("the first row of a table becomes its header", async () => {
    const { editor } = await goTo(TABLE, "b", "Table row options");
    await press("Enter");
    await choose("Header row");
    expect(editor.getHTML().match(/<th/g)).toHaveLength(3);
    expect(focused()).toBe("the text");
  });

  it("a row gets a background", async () => {
    const { editor } = await goTo(TABLE, "e", "Table row options");
    await press("Enter");
    await choose("Gray");
    expect(editor.getHTML().match(/background="gray"/g)).toHaveLength(3);
    expect(focused()).toBe("the text");
  });

  it.each([
    {
      handle: "Table row options",
      item: "Insert above",
      rows: ["a b c", "_ _ _", "d e f"],
    },
    {
      handle: "Table row options",
      item: "Insert below",
      rows: ["a b c", "d e f", "_ _ _"],
    },
    {
      handle: "Table column options",
      item: "Insert left",
      rows: ["a _ b c", "d _ e f"],
    },
    {
      handle: "Table column options",
      item: "Insert right",
      rows: ["a b _ c", "d e _ f"],
    },
  ])("$item goes into the middle of a table", async ({ handle, item, rows }) => {
    const { editor } = await goTo(TABLE, "e", handle);
    await press("Enter");
    await choose(item);
    expect(tableRows(editor)).toEqual(rows);
    expect(focused()).toBe("the text");
  });

  // The caret is where it was, whatever has been done: what is typed next goes there, and takes nothing away.
  describe("what is typed behind what a table's menu does", () => {
    const GRID = grid("abc", "def", "ghi");
    /** The items that change the rows. The others only change how the cells look. */
    const ROWS: Record<string, Record<string, string[]>> = {
      "Table row options": {
        "Header row": ["#a #b #c", "d e! f", "g h i"],
        "Insert above": ["a b c", "_ _ _", "d e! f", "g h i"],
        "Insert below": ["a b c", "d e! f", "_ _ _", "g h i"],
        // the row that was there, not its copy
        Duplicate: ["a b c", "d e! f", "d e f", "g h i"],
        "Clear contents": ["a b c", "_ ! _", "g h i"],
        // that cell is gone: the one in its place
        Delete: ["a b c", "g !h i"],
      },
      "Table column options": {
        "Header column": ["#a b c", "#d e! f", "#g h i"],
        "Insert left": ["a _ b c", "d _ e! f", "g _ h i"],
        "Insert right": ["a b _ c", "d e! _ f", "g h _ i"],
        Duplicate: ["a b b c", "d e! e f", "g h h i"],
        "Clear contents": ["a _ c", "d ! f", "g _ i"],
        Delete: ["a c", "d !f", "g i"],
      },
    };
    const LOOKS = ["a b c", "d e! f", "g h i"];
    const HANDLES = Object.keys(ROWS);

    /** A press of the mouse. It takes the focus to a button, unless that prevents it, and to nothing else here. */
    const click = async (element: Element) => {
      const init = { bubbles: true, cancelable: true };
      await act(async () => {
        if (element.dispatchEvent(new MouseEvent("mousedown", init))) (element as HTMLElement).focus();
      });
      await act(async () => {
        element.dispatchEvent(new MouseEvent("mouseup", init));
        (element as HTMLElement).click();
      });
      await act(async () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    };
    const handleOf = (name: string, index: number) => host.querySelectorAll(`[aria-label="${name}"]`)[index]!;
    const clickOnItem = (name: string) => click(items().find((item) => nameOf(item) === name)!);
    const clear = () => act(async () => root.render(null));
    const typed = async (editor: Editor) => {
      expect(focused()).toBe("the text");
      await act(async () => typeText(editor, "!"));
      return tableRows(editor);
    };

    const BY = {
      "the keyboard": {
        openMenu: async (handle: string) => {
          const { editor } = await goTo(GRID, "e", handle);
          await press("Enter");
          return editor;
        },
        choose,
      },
      "the mouse": {
        openMenu: async (handle: string) => {
          const editor = await open(GRID);
          await caretIn(editor, "e");
          await click(handleOf(handle, 1));
          return editor;
        },
        choose: clickOnItem,
      },
    };
    it.each(HANDLES.flatMap((handle) => (["the keyboard", "the mouse"] as const).map((by) => ({ handle, by }))))(
      "goes to where the caret was: each of the $handle, by $by",
      async ({ handle, by }) => {
        const { openMenu, choose: chooseItem } = BY[by];
        await openMenu(handle);
        // the one that shows and hides the colors changes nothing
        const names = items()
          .map(nameOf)
          .filter((name) => name !== "Color");
        expect(names).toEqual(expect.arrayContaining(Object.keys(ROWS[handle]!)));
        expect(names.length).toBeGreaterThan(12);
        const rows: Record<string, string[]> = {};
        for (const name of names) {
          // oxlint-disable no-await-in-loop -- one after the other
          await clear();
          const editor = await openMenu(handle);
          await chooseItem(name);
          rows[name] = await typed(editor);
          // oxlint-enable no-await-in-loop
        }
        expect(rows).toEqual(Object.fromEntries(names.map((name) => [name, ROWS[handle]![name] ?? LOOKS])));
      }
    );

    it.each([
      { handle: "Table row options", index: 2, caret: "h", rows: ["a b c", "d !e f"] },
      { handle: "Table column options", index: 2, caret: "f", rows: ["a b", "d !e", "g h"] },
    ])("stays in the table when the last one goes: $handle", async ({ handle, index, caret, rows }) => {
      const content = `${GRID}<p>behind</p>`;
      const byKeys = (await goTo(content, caret, handle)).editor;
      await press("Enter");
      await choose("Delete");
      expect(await typed(byKeys)).toEqual(rows);
      await clear();
      const byMouse = await open(content);
      await caretIn(byMouse, caret);
      await click(handleOf(handle, index));
      await clickOnItem("Delete");
      expect(await typed(byMouse)).toEqual(rows);
    });

    it("goes to where the caret was in another row than the one of the menu", async () => {
      const editor = await open(GRID);
      await caretIn(editor, "b");
      await click(handleOf("Table row options", 2));
      await clickOnItem("Insert above");
      expect(await typed(editor)).toEqual(["a b! c", "d e f", "_ _ _", "g h i"]);
    });

    it.each([
      { handle: "Table row options", rows: ["a b c", "_ _ _", "!d e f", "g h i"], item: "Insert above" },
      { handle: "Table column options", rows: ["a _ !b c", "d _ e f", "g _ h i"], item: "Insert left" },
    ])("goes to the first cell of the $handle when there was no caret", async ({ handle, rows, item }) => {
      const editor = await open(GRID);
      expect(focused()).toBe("nothing");
      await click(handleOf(handle, 1));
      await clickOnItem(item);
      expect(await typed(editor)).toEqual(rows);
    });

    it("empties the row that a handle has selected, as long as nothing is done", async () => {
      const editor = await open(GRID);
      await caretIn(editor, "e");
      await click(handleOf("Table row options", 1));
      await press("Escape", "Escape");
      expect(await typed(editor)).toEqual(["a b c", "_ _ !", "g h i"]);
    });

    it.each(["the keyboard", "the mouse"] as const)(
      "goes to where the caret was in a table that lacked a cell, by %s",
      async (by) => {
        const lacking = grid("ab", "de", "ghi");
        const row = "Table row options";
        const editor = by === "the mouse" ? await open(lacking) : (await goTo(lacking, "e", row)).editor;
        if (by === "the mouse") {
          await caretIn(editor, "e");
          await click(handleOf(row, 1));
        } else await press("Enter");
        await BY[by].choose("Insert above");
        expect(await typed(editor)).toEqual(["a b _", "_ _ _", "d e! _", "g h i"]);
      }
    );

    it("goes to where the caret was when the keys have opened the menu and the mouse chooses from it", async () => {
      const { editor } = await goTo(GRID, "e", "Table row options");
      await press("Enter");
      await clickOnItem("Gray");
      expect(await typed(editor)).toEqual(LOOKS);
    });

    it("goes to the first cell when the caret was outside of the table that the user has selected cells of", async () => {
      const editor = await open(`<p>x</p>${GRID}`);
      await caretIn(editor, "x");
      const [, , , d, e] = cellsOf(editor);
      // as an undo does, which brings back what was selected
      await act(async () => editor.commands.setCellSelection({ anchorCell: d!, headCell: e }));
      await click(handleOf("Table row options", 1));
      await clickOnItem("Gray");
      expect(await typed(editor)).toEqual(["a b c", "!d e f", "g h i"]);
    });

    it.each(["the keyboard", "the mouse"] as const)(
      "takes the place of an image that was selected, by %s",
      async (by) => {
        const editor = await open(`<table><tbody><tr><td><p>a</p></td><td>${IMAGE}<p>b</p></td></tr></tbody></table>`);
        await select(editor, "imageComponent");
        const { selection } = editor.state;
        if (by === "the mouse") await click(handleOf("Table row options", 0));
        else {
          await press("Alt+F10");
          while (focused() !== "Table row options")
            // oxlint-disable-next-line no-await-in-loop -- one after the other
            await press("Tab");
          await press("Enter");
        }
        await BY[by].choose("Gray");
        expect(focused()).toBe("the text");
        expect(editor.state.selection.eq(selection)).toBe(true);
      }
    );

    it("empties the cells that the user had selected himself before the keys went to the menu", async () => {
      const editor = await open(GRID);
      await caretIn(editor, "e");
      const [, , , d, e] = cellsOf(editor);
      await act(async () => editor.commands.setCellSelection({ anchorCell: d!, headCell: e }));
      await press("Alt+F10", "Enter");
      await choose("Gray");
      expect(await typed(editor)).toEqual(["a b c", "_ ! f", "g h i"]);
    });

    it("goes into the text around a table that goes as a whole", async () => {
      const { editor } = await goTo(`<p>x</p>${grid("ab")}<p>y</p>`, "b", "Table row options");
      await press("Enter");
      await choose("Delete");
      expect(focused()).toBe("the text");
      await act(async () => typeText(editor, "!"));
      expect(bare(editor.getHTML())).toBe("<p>x</p><p>!y</p>");
    });

    // There the text has the focus before the change is made, which is for the row that the menu has selected.
    it("goes to where the caret was on a tablet too", async () => {
      vi.spyOn(navigator, "platform", "get").mockReturnValue("iPad");
      const { editor } = await goTo(GRID, "e", "Table row options");
      await press("Enter");
      await choose("Insert below");
      expect(await typed(editor)).toEqual(["a b c", "d e! f", "_ _ _", "g h i"]);
    });
  });

  it.each([
    {
      button: "Insert rows",
      rows: ["a b c", "d e f", "_ _ _", "_ _ _"],
    },
    {
      button: "Insert columns",
      rows: ["a b c _ _", "d e f _ _"],
    },
  ])("$button adds one at the end for each press", async ({ button, rows }) => {
    const { editor, before } = await goTo(TABLE, "a", button);
    await press("Enter", " ");
    expect(tableRows(editor)).toEqual(rows);
    expect(focused()).toBe(button);
    await press("Escape");
    expect(editor.state.selection.eq(before)).toBe(true);
  });

  it("a menu of a table closes at Escape, and another leads back to the caret", async () => {
    const { editor, before } = await goTo(TABLE, "e", "Table row options");
    await press("Enter");
    expect(editor.state.selection.eq(before)).toBe(false);
    await press("Escape");
    expect(focused()).toBe("Table row options");
    await press("Escape");
    expect(focused()).toBe("the text");
    expect(editor.state.selection.eq(before)).toBe(true);
  });

  it("a block is doubled, or taken away", async () => {
    const { editor, before } = await goTo("<p>x</p><p>y</p>", "x", "Block actions");
    await press("Enter");
    expect(focused()).toBe("Delete");
    await press("Escape");
    expect(focused()).toBe("Block actions");
    await press("Escape");
    expect(editor.state.selection.eq(before)).toBe(true);
    await press("Alt+F10", "Enter");
    await choose("Duplicate");
    expect(focused()).toBe("the text");
    // in the one that was there, before its copy
    await act(async () => typeText(editor, "!"));
    expect(bare(editor.getHTML())).toBe("<p>x!</p><p>x</p><p>y</p>");
    await press("Alt+F10", "Enter", "Enter");
    expect(focused()).toBe("the text");
    await act(async () => typeText(editor, "!"));
    expect(bare(editor.getHTML())).toBe("<p>!x</p><p>y</p>");
  });

  describe("an image", () => {
    const goToImage = async (name: string) => {
      const editor = await open(`<p>x</p>${IMAGE}<p>y</p>`);
      await select(editor, "imageComponent");
      await press("Alt+F10");
      while (focused() !== name)
        // oxlint-disable-next-line no-await-in-loop -- one after the other
        await press("Tab");
      return editor;
    };
    const isSelected = ({ state: { selection } }: Editor) =>
      selection instanceof NodeSelection && selection.node.type.name === "imageComponent";

    it("is put in the middle, and stays selected", async () => {
      const editor = await goToImage("Align image");
      await press("Enter", "Tab", "Escape");
      expect(focused()).toBe("Align image");
      await press("Enter", "Tab", "Tab", "Enter");
      expect(editor.getHTML()).toContain('alignment="center"');
      expect(focused()).toBe("the text");
      expect(isSelected(editor)).toBe(true);
    });

    it("gets wider and narrower by the arrows, and then the way goes on", async () => {
      const editor = await goToImage("Resize image");
      const image = host.querySelector("img")!;
      Object.defineProperties(image, { naturalWidth: { value: 200 }, naturalHeight: { value: 100 } });
      await act(async () => image.dispatchEvent(new Event("load")));
      const width = () => parseFloat(/width="(\d+)px"/.exec(editor.getHTML())![1]!);
      await press("ArrowRight");
      const wider = width();
      await press("ArrowLeft");
      expect(width()).toBe(wider - 10);
      expect(focused()).toBe("Resize image");
      await press("ArrowDown");
      expect(focused()).toBe("Block actions");
      await press("Shift+Tab", "Escape");
      expect(isSelected(editor)).toBe(true);
    });

    it("is shown in full screen, and closed", async () => {
      const editor = await goToImage("View image in full screen");
      await press("Enter");
      // its first button closes it
      const close = document.querySelector<HTMLElement>('[role="dialog"] button')!;
      await act(async () => close.click());
      await act(async () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      expect(focused()).toBe("View image in full screen");
      expect(isSelected(editor)).toBe(true);
    });

    it("is downloaded once for all presses, and the focus of a way to give that up goes back to the text", async () => {
      let finish!: () => void;
      const download = vi.mocked(images.images.download);
      download.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
      const editor = await goToImage("Download image");
      await press("Enter", "Enter");
      expect(download).toHaveBeenCalledTimes(1);
      expect(focused()).toBe("Downloading image");
      await press("Tab");
      expect(focused()).toBe("Cancel");
      await act(async () => finish());
      expect(focused()).toBe("the text");
      expect(isSelected(editor)).toBe(true);
    });
  });
});

it.each(["where it is pressed in the text", "at the end, by the button that goes on writing"])(
  "a pointer that ends the way through the controls leaves the caret %s",
  async (where) => {
    const editor = await open("<p>first</p><p>last</p>");
    await caretIn(editor, "first");
    await press("Alt+F10");
    const isInText = where.includes("pressed");
    vi.spyOn(editor.view, "posAtCoords").mockReturnValue(null);
    const target = isInText
      ? editor.view.dom.querySelectorAll("p")[1]!
      : host.querySelector<HTMLElement>('button[aria-label="Continue writing"]')!;
    await act(async () => {
      target.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      if (isInText) {
        // what the browser does then
        editor.view.focus();
        editor.commands.setTextSelection(9);
      } else target.click();
    });
    await act(async () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    expect(focused()).toBe("the text");
    expect(editor.state.selection.$from.parent.textContent).toBe("last");
  }
);

it("a control that goes while the focus is elsewhere on the page takes nobody back to the text", async () => {
  const editor = await open(callout("<p>n</p>"));
  await caretIn(editor, "n");
  await press("Alt+F10");
  const elsewhere = document.body.appendChild(document.createElement("button"));
  await act(async () => elsewhere.focus());
  await act(async () => editor.commands.setContent("<p>new</p>"));
  expect(document.activeElement).toBe(elsewhere);
});

const send = (init: KeyboardEventInit) =>
  document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));
it("lets the keys of a control go on where they are held with others, or finish what an IME composes", async () => {
  await caretIn(await open(callout("<p>n</p>")), "n");
  await press("Alt+F10");
  const heard = vi.fn();
  document.addEventListener("keydown", heard);
  for (const init of [
    { key: "Escape", isComposing: true },
    { key: "ArrowLeft", metaKey: true },
    { key: "Tab", ctrlKey: true },
  ])
    expect(send(init)).toBe(true);
  expect(heard).toHaveBeenCalledTimes(3);
  expect(focused()).toBe("Callout icon");
  // while the page or the dialog around hears of none that the controls take
  expect(send({ key: "Escape" })).toBe(false);
  expect(heard).toHaveBeenCalledTimes(3);
  document.removeEventListener("keydown", heard);
});

describe("an Enter that is held down", () => {
  /** Says whether the browser does something with it as well: in a text, it breaks the line by itself. */
  const enter = async (repeat = false) => {
    const target = document.activeElement as HTMLElement;
    let isLeft = true;
    await act(async () => {
      const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, repeat });
      isLeft = target.dispatchEvent(event);
      if (isLeft && target.matches("button")) target.click();
    });
    await act(async () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
    return isLeft;
  };
  const sent = vi.fn<() => void>();
  /** The editor of a comment, where an Enter in the text sends it. */
  const openComment = async (content: string) => {
    sent.mockClear();
    await act(async () =>
      root.render(
        <LiteTextEditorWithRef
          id="comment"
          editable
          disabledExtensions={noExtensionsDisabled}
          label="Text"
          getEditorMetaData={getEditorMetaData}
          initialValue={content}
          mentionHandler={mentionHandler}
          onEnterKeyPress={sent}
        />
      )
    );
    await act(async () => new Promise((resolve) => setTimeout(resolve)));
    return host.querySelector<HTMLElement & { editor: Editor }>(".ProseMirror")!.editor;
  };

  it("on a checkbox ticks it once, and sends no comment", async () => {
    const editor = await openComment(task("says"));
    await caretIn(editor, "says");
    await press("Alt+F10");
    await enter();
    expect(focused()).toBe("the text");
    for (let times = 0; times < 3; times++)
      // oxlint-disable-next-line no-await-in-loop -- one after the other
      await enter(true);
    expect(editor.getHTML()).toContain('data-checked="true"');
    expect(sent).not.toHaveBeenCalled();
    await enter();
    expect(sent, "pressed anew, in the text").toHaveBeenCalledOnce();
  });

  it("on a checkbox of a page that is busy, which gets all of it before the focus has gone, ticks it once too", async () => {
    const editor = await openComment(task("says"));
    await caretIn(editor, "says");
    await press("Alt+F10");
    const checkbox = document.activeElement!;
    await act(async () => {
      for (const repeat of [false, true, true, true])
        checkbox.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, repeat }));
    });
    expect(editor.getHTML()).toContain('data-checked="true"');
    expect(sent).not.toHaveBeenCalled();
  });

  it("on what gives the focus to the text breaks no line there, and one of the text breaks one each time", async () => {
    const editor = await open(callout("<p>note</p>"));
    await caretIn(editor, "note");
    await press("Alt+F10", "Tab", "Enter", "Tab");
    await enter();
    expect(focused()).toBe("the text");
    const lines = () => editor.view.dom.querySelectorAll("p").length;
    expect(await enter(true)).toBe(false);
    expect(lines()).toBe(1);
    await enter();
    await enter(true);
    expect(lines()).toBe(3);
  });

  it("is the only key held down that the text does not take: a Tab goes on through it", async () => {
    const editor = await open("<p>x</p>");
    await act(async () => editor.view.focus());
    const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true, repeat: true });
    await act(async () => editor.view.dom.dispatchEvent(tab));
    expect(tab.defaultPrevented).toBe(false);
  });
});

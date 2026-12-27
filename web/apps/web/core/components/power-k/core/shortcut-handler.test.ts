// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { afterEach, beforeEach, describe, expect, it, onTestFinished } from "vitest";
import { PowerKCommandRegistry } from "./registry";
import { ShortcutHandler } from "./shortcut-handler";
import type { TPowerKCommandConfig, TPowerKContext } from "./types";

// The keys pressed anywhere on the page, as the document's listener hears them: which command each runs, and which are
// left to the browser and to what has the focus.

const context: TPowerKContext = {
  params: { workspaceSlug: "ws" },
  activeCommand: null,
  activeContext: null,
  shouldShowContextBasedActions: true,
  setShouldShowContextBasedActions: () => {},
  navigate: () => {},
  closePalette: () => {},
  setActiveCommand: () => {},
  setActivePage: () => {},
};

const consume = (event: KeyboardEvent) => {
  event.preventDefault();
  event.stopPropagation();
};

it.each(["ctrlKey", "metaKey"] as const)(
  "%s+K consumed by the document-root host cannot reopen the palette; a later free key still opens it",
  (modifier) => {
    let opened = 0;
    const handler = new ShortcutHandler(
      new PowerKCommandRegistry(),
      () => context,
      () => {
        opened++;
      }
    );
    // Production hydrates at document: stopping propagation there cannot stop another document listener.
    const press = (details: KeyboardEventInit = {}) =>
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "k", [modifier]: true, bubbles: true, cancelable: true, ...details })
      );
    document.addEventListener("keydown", consume);
    document.addEventListener("keydown", handler.handleKeyDown);
    try {
      press();
      expect(opened).toBe(0);
      document.removeEventListener("keydown", consume);
      press({ isComposing: true });
      press({ keyCode: 229 });
      expect(opened).toBe(0);
      press();
      expect(opened).toBe(1);
    } finally {
      document.removeEventListener("keydown", consume);
      document.removeEventListener("keydown", handler.handleKeyDown);
      handler.destroy();
    }
  }
);

describe("the shortcuts of the commands", () => {
  type Keys = Pick<TPowerKCommandConfig, "shortcut" | "keySequence" | "modifierShortcut">;
  /** The commands the last press ran, by their ids. */
  let ran: string[];
  /** A command that says it ran, by its id, run by the keys given. */
  const command = (id: string, keys: Keys): TPowerKCommandConfig => ({
    id,
    i18n_title: id,
    group: "miscellaneous",
    type: "action",
    action: () => void ran.push(id),
    closeOnSelect: true,
    isVisible: () => true,
    isEnabled: () => true,
    ...keys,
  });
  let handler: ShortcutHandler;
  /** How many times the palette was opened since the test began. */
  let opened: number;
  beforeEach(() => {
    ran = [];
    opened = 0;
    const registry = new PowerKCommandRegistry();
    registry.register([
      command("help", { modifierShortcut: "cmd+/" }),
      command("copy id", { modifierShortcut: "cmd+." }),
      command("copy url", { modifierShortcut: "cmd+shift+," }),
      command("copy title", { modifierShortcut: "cmd+shift+'" }),
      command("delete", { modifierShortcut: "cmd+backspace" }),
      command("assign to me", { shortcut: "i" }),
      command("search", { shortcut: "/" }),
      command("go home", { keySequence: "gh" }),
      command("favorite", { modifierShortcut: "shift+f" }),
    ]);
    handler = new ShortcutHandler(
      registry,
      () => context,
      () => {
        opened++;
      }
    );
    document.addEventListener("keydown", handler.handleKeyDown);
  });
  afterEach(() => {
    document.removeEventListener("keydown", handler.handleKeyDown);
    handler.destroy();
  });
  /** Presses a key: the commands it runs, and whether its default is kept from the browser. */
  function press(keys: KeyboardEventInit, target: Element = document.body) {
    ran = [];
    const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...keys });
    target.dispatchEvent(event);
    return { ran, prevented: event.defaultPrevented };
  }

  const [ctrl, shift] = [{ ctrlKey: true }, { ctrlKey: true, shiftKey: true }];
  it.each<[string, KeyboardEventInit, string]>([
    ["Ctrl+/", { key: "/", code: "Slash", ...ctrl }, "help"],
    ["Ctrl+/ on the number pad", { key: "/", code: "NumpadDivide", ...ctrl }, "help"],
    ["Ctrl+/ on a German keyboard, whose / is Shift+7", { key: "/", code: "Digit7", ...shift }, "help"],
    ["Ctrl+.", { key: ".", code: "Period", ...ctrl }, "copy id"],
    ["Ctrl+Shift+comma, which types <", { key: "<", code: "Comma", ...shift }, "copy url"],
    ["Ctrl+Shift+comma on a German keyboard, which types ;", { key: ";", code: "Comma", ...shift }, "copy url"],
    // where a key is comes before what it types: by that alone this one is Ctrl+., another command's
    ["Ctrl+Shift+comma on a French keyboard, which types .", { key: ".", code: "Comma", ...shift }, "copy url"],
    ["Ctrl+Shift+', which types a double quote", { key: '"', code: "Quote", ...shift }, "copy title"],
    ["Ctrl+Shift+' on a German keyboard, whose ' is Shift+#", { key: "'", code: "Backslash", ...shift }, "copy title"],
    ["Ctrl+Backspace", { key: "Backspace", code: "Backspace", ...ctrl }, "delete"],
  ])("runs the command of a shortcut wherever the keyboard has its keys: %s", (_, keys, id) => {
    expect(press(keys)).toEqual({ ran: [id], prevented: true });
  });

  it.each<[string, KeyboardEventInit]>([
    ["Ctrl+-, the zoom, on a German keyboard, whose - is where a US one has /", { key: "-", code: "Slash", ...ctrl }],
    ["Cmd+Z on a Dvorak keyboard, whose Z is where a US one has /", { key: "z", code: "Slash", metaKey: true }],
    [
      "Cmd+Shift+W on a Dvorak keyboard, whose W is where a US one has the comma",
      { key: "W", code: "Comma", metaKey: true, shiftKey: true },
    ],
    ["Ctrl+Shift+Backspace, no Ctrl+Backspace", { key: "Backspace", code: "Backspace", ...shift }],
  ])("leaves the browser the keys that are no shortcut: %s", (_, keys) => {
    expect(press(keys)).toEqual({ ran: [], prevented: false });
  });

  it.each<[string, KeyboardEventInit]>([
    ["on a US keyboard", { key: "/", code: "Slash" }],
    ["on the number pad", { key: "/", code: "NumpadDivide" }],
    ["on a German keyboard, where it is Shift+7", { key: "/", code: "Digit7", shiftKey: true }],
    ["on a French keyboard, where it is Shift+:", { key: "/", code: "Period", shiftKey: true }],
  ])("runs the command of a mark by the key that types it, held Shift or not: / %s", (_, keys) => {
    expect(press(keys)).toEqual({ ran: ["search"], prevented: true });
  });

  it("leaves a mark to a field it is typed in and to an open dialog, and is none with Ctrl, Alt or Cmd held", () => {
    const field = document.createElement("input");
    document.body.append(field);
    onTestFinished(() => field.remove());
    for (const target of [field, buttonIn("dialog")])
      expect(press({ key: "/", code: "Slash" }, target)).toEqual({ ran: [], prevented: false });
    expect(press({ key: "/", code: "Slash", altKey: true })).toEqual({ ran: [], prevented: false });
    expect(press({ key: "/", code: "Slash", metaKey: true })).toEqual({ ran: ["help"], prevented: true });
    // a letter with Shift is another key than the letter
    expect(press({ key: "I", shiftKey: true })).toEqual({ ran: [], prevented: false });
  });

  /** A button on the page, in an element of role when one is given, until the test ends. */
  function buttonIn(role?: string) {
    const [around, button] = [document.createElement("div"), document.createElement("button")];
    if (role) around.setAttribute("role", role);
    around.append(button);
    document.body.append(around);
    onTestFinished(() => around.remove());
    return button;
  }

  it("runs a command by one key, by two in a row, and by a letter with Shift, pressed on a button of the page", () => {
    const button = buttonIn();
    expect(press({ key: "i" }, button)).toEqual({ ran: ["assign to me"], prevented: true });
    expect(press({ key: "g" }, button)).toEqual({ ran: [], prevented: false });
    expect(press({ key: "h" }, button)).toEqual({ ran: ["go home"], prevented: true });
    expect(press({ key: "F", shiftKey: true }, button)).toEqual({ ran: ["favorite"], prevented: true });
  });

  it.each(["Escape", "Tab", "ArrowDown", "Enter", "Home", "CapsLock"])(
    "runs a command by the key pressed right after %s, which types nothing: neither by itself nor in a row with others",
    (key) => {
      expect(press({ key })).toEqual({ ran: [], prevented: false });
      expect(press({ key: "i" })).toEqual({ ran: ["assign to me"], prevented: true });
      press({ key });
      expect(press({ key: "g" }).ran).toEqual([]);
      expect(press({ key: "h" })).toEqual({ ran: ["go home"], prevented: true });
      // it ends what was begun before it, too
      press({ key: "g" });
      press({ key });
      expect(press({ key: "h" }).ran).toEqual([]);
      press({ key });
      press({ key: "x" });
      press({ key });
      expect(press({ key: "i" })).toEqual({ ran: ["assign to me"], prevented: true });
    }
  );

  it("runs a command by the key pressed right after a wrong one: by itself, and in a row begun anew", () => {
    const runs = (...keys: string[]) => keys.map((key) => press({ key }).ran).flat();
    expect(runs("x", "i")).toEqual(["assign to me"]);
    expect(runs("g", "x", "i")).toEqual(["assign to me"]);
    expect(runs("g", "x", "g", "h")).toEqual(["go home"]);
    // the wrong key may be the one that begins the row, or the one that runs by itself
    expect(runs("g", "g", "h")).toEqual(["go home"]);
    expect(runs("g", "i")).toEqual(["assign to me"]);
    expect(runs("i", "h")).toEqual(["assign to me"]);
  });

  it("takes no part in a keydown that names no key, as the browser's autofill sends one", () => {
    expect(() => handler.handleKeyDown(new Event("keydown") as KeyboardEvent)).not.toThrow();
  });

  it("leaves the keys to whatever is edited, however it says so, and to what is in it", () => {
    for (const written of ["true", "TRUE", "", "plaintext-only"]) {
      const editable = document.createElement("div");
      editable.setAttribute("contenteditable", written);
      const link = editable.appendChild(document.createElement("a"));
      document.body.append(editable);
      onTestFinished(() => editable.remove());
      for (const target of [editable, link])
        expect(press({ key: "i" }, target), `contenteditable="${written}"`).toEqual({ ran: [], prevented: false });
    }
  });

  it("hears the keys pressed on what is not edited, a control in an editor too", () => {
    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    const control = editable.appendChild(document.createElement("button"));
    control.setAttribute("contenteditable", "false");
    document.body.append(editable);
    onTestFinished(() => editable.remove());
    expect(press({ key: "i" }, control)).toEqual({ ran: ["assign to me"], prevented: true });
  });

  it.each(["dialog", "menu", "listbox"])(
    "leaves an open %s the letters pressed in it, with Shift or without, and runs what Ctrl or Cmd is held for",
    (role) => {
      const button = buttonIn(role);
      for (const target of [button, button.parentElement!]) {
        for (const keys of [{ key: "i" }, { key: "g" }, { key: "h" }, { key: "F", shiftKey: true }])
          expect(press(keys, target), keys.key).toEqual({ ran: [], prevented: false });
        expect(press({ key: "/", code: "Slash", ctrlKey: true }, target)).toEqual({ ran: ["help"], prevented: true });
      }
      expect(opened).toBe(0);
      expect(press({ key: "k", metaKey: true }, button)).toEqual({ ran: [], prevented: true });
      expect(opened).toBe(1);
    }
  );
});

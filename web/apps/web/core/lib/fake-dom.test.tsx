// @vitest-environment jsdom
/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, expect, it, vi } from "vitest";
import {
  all,
  allNamed,
  button,
  click,
  dialog,
  draw,
  escape,
  find,
  get,
  key,
  names,
  pick,
  press,
  strike,
  type,
} from "./fake-dom";

// The words of the tests that draw a page: what they find, what they do, and how they fail.

const heard = vi.fn<(what: string) => void>();
beforeEach(async () => {
  vi.useFakeTimers();
  heard.mockReset();
  await draw(
    <main onKeyDown={(event) => heard(`${event.key} on ${(event.target as HTMLElement).id || "the page"}`)}>
      <button onClick={() => setTimeout(() => heard("saved"), 60)}> Save it </button>
      <button aria-label="Close">x</button>
      <button>
        <span aria-hidden="true">+</span> Add
      </button>
      <section>
        <button>Twice</button>
      </section>
      <button>Twice</button>
      <div aria-hidden="true">
        <button>Hidden</button>
      </div>
      <label>
        Name <input id="name" onChange={(event) => heard(event.target.value)} />
      </label>
      <button id="taken" onKeyDown={(event) => event.preventDefault()} onClick={() => heard("clicked")}>
        Taken
      </button>
      <button id="native" onClick={() => heard("clicked")}>
        Native
      </button>
    </main>
  );
});

it("finds by the name a screen reader says, and not what is hidden from it", () => {
  expect(names("button")).toEqual(["Save it", "Close", "Add", "Twice", "Twice", "Taken", "Native"]);
  expect([button("Close").textContent, find("button", "x"), find("button", "Hidden")]).toEqual([
    "x",
    undefined,
    undefined,
  ]);
  expect(get("textbox", "Name").id).toBe("name");
  expect([dialog(), all("button", dialog()), find("button", "Close", dialog())]).toEqual([null, [], undefined]);
});

it("fails on a name that is not there, and on one that two have, unless told where", () => {
  expect(() => button("Send")).toThrow('No button "Send" among: Save it | Close');
  expect(() => find("button", "Twice")).toThrow('2 of button "Twice": say which');
  expect(button("Twice", document.querySelector("section"))).toBe(allNamed("button", "Twice")[0]);
});

it("a click leaves the focus and the time as they are; a press takes the focus, and what it begins is done", async () => {
  await click("Save it");
  expect([document.activeElement, heard.mock.calls]).toEqual([document.body, []]);
  await press("Save it");
  expect([document.activeElement, heard.mock.calls]).toEqual([button("Save it"), [["saved"], ["saved"]]]);
  await expect(press(null)).rejects.toThrow("nothing there");
});

it("types into a field, and strikes a key on what has the focus", async () => {
  await type(get("textbox", "Name"), "Ada");
  get("textbox", "Name").focus();
  await key("a", { ctrlKey: true });
  await escape();
  expect(heard.mock.calls.flat()).toEqual(["Ada", "a on name", "Escape on name"]);
});

it("each can be followed by a then, which waits for it", async () => {
  const order: string[] = [];
  await click("Native").then(async () => {
    await type(get("textbox", "Name"), "Ada").then(() => order.push("typed"));
    return order.push("then");
  });
  expect([order, heard.mock.calls.flat()]).toEqual([
    ["typed", "then"],
    ["clicked", "Ada"],
  ]);
});

it("picks an option as a pointer does, goes down on it, up, and clicks", async () => {
  await draw(
    <ul role="listbox">
      <li role="option" aria-selected={false}>
        Urgent
      </li>
    </ul>
  );
  for (const what of ["mousedown", "mouseup", "click"])
    get("option", "Urgent").addEventListener(what, () => heard(what));
  await pick("Urgent");
  expect(heard.mock.calls.flat()).toEqual(["mousedown", "mouseup", "click"]);
  await expect(pick("High")).rejects.toThrow('No option "High" among: Urgent');
});

it("Enter struck on a button clicks it, but one whose key was taken, and in an input method", async () => {
  await strike(button("Taken"), "Enter");
  await strike(button("Native"), "Enter", { isComposing: true });
  // Safari's, which ends what is composed first
  await strike(button("Native"), "Enter", { keyCode: 229 });
  await strike(button("Native"), "ArrowDown");
  expect(heard.mock.calls.flat()).not.toContain("clicked");
  await strike(button("Native"), " ");
  expect(heard.mock.calls.flat().at(-1)).toBe("clicked");
});

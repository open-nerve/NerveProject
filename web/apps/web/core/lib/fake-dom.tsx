/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// The page a test draws in jsdom, and what a person does on it: each test that imports this file starts with an empty
// page and leaves none. What is on the page is found by its role and its name, as a person or a screen reader finds it,
// anywhere in the document: a dialog's and a menu's are outside the page. These are the words of every test; a test's
// own say what its page has (its field, its row), over these, and a name here means nothing else there. What pages of a
// kind have in common is that kind's own file (components/common/fake-quick-actions.tsx).

import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { isComposing } from "@nerve/utils";
import { StoreContext } from "@/hooks/store/store-context";
import type { RootStore } from "@/store/root.store";
import { afterEach, beforeEach, vi } from "vitest";

/** Where the page is drawn. */
export let host: HTMLDivElement;
/** Its React root, for what is drawn in one act with something else; draw() is for the rest. */
export let root: Root;

beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  try {
    await takeDown();
  } finally {
    // what a failed test left in the document, a dialog's portal, is no later test's
    document.body.replaceChildren();
  }
});

// Each is an async function, not the act it makes: what an act gives can be awaited, but a then on it gives nothing.

/** Draws the page, or what it is now; in a tab's stores, if given them (issueStoreTab().app). */
export const draw = async (page: ReactNode, app?: RootStore) => {
  await act(async () => root.render(app ? <StoreContext.Provider value={app}>{page}</StoreContext.Provider> : page));
};

/** Takes the page down before the test ends, as leaving it does; the next draw() is of a new one. */
export const takeDown = async () => {
  await act(async () => root.unmount());
  root = createRoot(host);
};

/** Moves the fake time on, so that what the page does next is done: a transition, a menu's opening, an answer's effect. */
export const settle = async (ms = 100) => {
  await act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
};

/** The network comes back, long enough after what was read before for SWR to read it all again. */
export const backOnline = async () => {
  await settle(5_000);
  await act(async () => void window.dispatchEvent(new Event("online")));
};

/** What a role is written as in the markup; any other is looked for by its attribute. */
const ROLES = {
  button: 'button:not([role]), [role="button"]',
  link: "a[href]:not([role])",
  textbox: 'input:not([type]), input[type="text"], input[type="email"], input[type="password"], textarea',
  heading: "h1, h2, h3, h4, h5, h6",
};
type Role = keyof typeof ROLES | "dialog" | "menu" | "menuitem" | "option" | "tab" | "region" | "alert";
type ElementOf<R extends Role> = R extends "button" | "menuitem"
  ? HTMLButtonElement
  : R extends "textbox"
    ? HTMLInputElement
    : HTMLElement;
/** Where to look: anywhere, in a part of the page, or in one that is not there, which has nothing. */
type Within = ParentNode | null | undefined;

const words = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

/** An element's name as a screen reader gives it: its label, or its text. */
function nameOf(element: Element): string {
  const own = element.getAttribute("aria-label");
  if (own) return words(own);
  const by = element.getAttribute("aria-labelledby");
  if (by)
    return words(
      by
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent)
        .join(" ")
    );
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)
    return words(Array.from(element.labels ?? [], ({ textContent }) => textContent).join(" ") || element.placeholder);
  return words(saidOf(element));
}

/** The text of an element but for what is hidden from a screen reader: an icon's, an arrow's. */
function saidOf(element: Element) {
  if (!element.querySelector('[aria-hidden="true"]')) return element.textContent;
  const copy = element.cloneNode(true) as Element;
  for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
  return copy.textContent;
}

/** Every element of role in within, in the page's order, but what is hidden from everyone (inert, aria-hidden). */
export const all = <R extends Role>(role: R, within: Within = document): ElementOf<R>[] =>
  [
    ...(within?.querySelectorAll<ElementOf<R>>((ROLES as Partial<Record<Role, string>>)[role] ?? `[role="${role}"]`) ??
      []),
  ].filter((element) => !element.closest('[inert], [aria-hidden="true"]'));

/** The names of what has role in within. */
export const names = (role: Role, within?: Within) => all(role, within).map(nameOf);

/** Every element of role that name names: a page may well have two, a picture's button beside the words that say it. */
export const allNamed = <R extends Role>(role: R, name: string, within: Within = document) =>
  all(role, within).filter((element) => nameOf(element) === name);

/** The element of role that name names, if there is one; fails when there are several: within, or allNamed(), tells which. */
export function find<R extends Role>(role: R, name: string, within: Within = document): ElementOf<R> | undefined {
  const found = allNamed(role, name, within);
  if (found.length > 1) throw new Error(`${found.length} of ${role} "${name}": say which`);
  return found[0];
}

/** The element of role that name names: fails, saying what there is, when there is none. */
export function get<R extends Role>(role: R, name: string, within: Within = document): ElementOf<R> {
  const found = find(role, name, within);
  if (!found) throw new Error(`No ${role} "${name}" among: ${names(role, within).join(" | ") || "none"}`);
  return found;
}

/** The button that name names; find("button", name) where there may be none. */
export const button = (name: string, within: Within = document) => get("button", name, within);

/** The dialog that is open, if one is. */
export const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');

/** What is pressed: an element, which must be there, or the button a name names. */
type Target = string | HTMLElement | null | undefined;
function targetOf(target: Target, within: Within): HTMLElement {
  if (typeof target === "string") return button(target, within);
  if (!target) throw new Error("There is nothing there to press");
  return target;
}

/** A click and no more: no time passes. A button takes the focus by it, as any press gives it (fake-lost-focus.ts). */
export const click = async (target: Target, within: Within = document) => {
  await act(async () => targetOf(target, within).click());
};

/** Presses it as a person does, and lets what that begins be done: it has the focus, a button or not, then the click. */
export async function press(target: Target, within: Within = document) {
  await act(async () => {
    const pressed = targetOf(target, within);
    pressed.focus();
    pressed.click();
  });
  await settle();
}

/**
 * The pointer comes onto it and rests there, long enough for a tooltip to open: a mouse's events as a browser gives
 * them, the pointer's and then the mouse's, on the element alone and up from it.
 */
export async function rest(target: Element | null | undefined) {
  await act(async () => {
    if (!target) throw new Error("There is nothing there to rest on");
    for (const type of ["pointerover", "pointerenter", "mouseover", "mouseenter", "mousemove"])
      target.dispatchEvent(new MouseEvent(type, { bubbles: !type.endsWith("enter") }));
  });
  await settle(1_000);
}

/**
 * Picks an option, by its name or as an element, with the pointer: a list that opens under a field picks as the pointer
 * goes down, before the field would lose the focus, or at the click. No time passes.
 */
export const pick = async (target: Target, within: Within = document) => {
  await act(async () => {
    const option = typeof target === "string" ? get("option", target, within) : targetOf(target, within);
    for (const name of ["mousedown", "mouseup"])
      option.dispatchEvent(new MouseEvent(name, { bubbles: true, cancelable: true, button: 0 }));
    option.click();
  });
};

/** Writes value in a field, which must be there, as typing it does. */
export const type = async (field: Element | null | undefined, value: string) => {
  await act(async () => {
    if (!field) throw new Error("There is no field to type in");
    const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    // React reads a field by its own setter, which a plain assignment goes through and hides
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

/** A key goes down, on what has the focus or on what is given, which must be there, and no time passes. */
export const key = async (
  name: string,
  init: KeyboardEventInit = {},
  at: Element | null = document.activeElement ?? document.body
) => {
  await act(async () => {
    if (!at) throw new Error("There is nothing there to press a key on");
    at.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init }));
  });
};

/** Escape, as key, and what follows it. */
export async function escape(init?: KeyboardEventInit, at?: Element | null) {
  await key("Escape", init, at);
  await settle();
}

/**
 * A key struck on a control, which has the focus, and what follows: it goes down and up, and Enter and Space then click a
 * native button, unless a handler took the key or an input method has it. jsdom does no such click itself.
 */
export async function strike(control: Element | null, name: string, init: KeyboardEventInit = {}) {
  await act(async () => {
    if (!(control instanceof HTMLElement)) throw new Error("There is no control to strike a key on");
    control.focus();
    const event = { key: name, bubbles: true, cancelable: true, ...init };
    const [down, up] = [new KeyboardEvent("keydown", event), new KeyboardEvent("keyup", event)];
    const free = [down, up].map((each) => control.dispatchEvent(each));
    if (free.every(Boolean) && !isComposing(down) && ["Enter", " "].includes(name) && control.matches("button"))
      control.click();
  });
  await settle();
}

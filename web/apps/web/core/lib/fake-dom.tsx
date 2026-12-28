/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// The page a test draws in jsdom, and what a person does on it: each test that imports this file starts with an empty
// page and leaves none. What is on the page is found by its role and its name, as a person or a screen reader finds it,
// anywhere in the document: a dialog's and a menu's are outside the page. What a page of a kind has besides (a row, its
// menu) is that kind's own file, over this one (components/common/fake-quick-actions.tsx).

import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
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

/** Draws the page, or what it is now; in a tab's stores, if given them (issueStoreTab().app). */
export const draw = (page: ReactNode, app?: RootStore) =>
  act(async () => root.render(app ? <StoreContext.Provider value={app}>{page}</StoreContext.Provider> : page));

/** Takes the page down before the test ends, as leaving it does. */
export const takeDown = () => act(async () => root.unmount());

/** Moves the fake time on, so that what the page does next is done: a transition, a menu's opening, an answer's effect. */
export const settle = (ms = 50) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

/** What a role is written as in the markup; any other is looked for by its attribute. */
const ROLES: Record<string, string> = {
  button: 'button:not([role]), [role="button"]',
  link: "a[href]:not([role])",
  textbox: 'input:not([type]), input[type="text"], input[type="email"], input[type="password"], textarea',
  heading: "h1, h2, h3, h4, h5, h6",
};

const words = (text: string | null | undefined) => (text ?? "").replace(/\s+/g, " ").trim();

/** An element's name as a screen reader gives it: its label, or its text. */
export function nameOf(element: Element): string {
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
  return words(element.textContent);
}

/** Every element of role in within, in the page's order, but what is hidden from everyone (inert, aria-hidden). */
export const all = (role: string, within: ParentNode = document) =>
  [...within.querySelectorAll<HTMLElement>(ROLES[role] ?? `[role="${role}"]`)].filter(
    (element) => !element.closest('[inert], [aria-hidden="true"]')
  );

/** The names of what has role in within. */
export const names = (role: string, within?: ParentNode) => all(role, within).map(nameOf);

/** The element of role that name names: fails, saying what there is, when there is none. */
export function get(role: string, name: string, within?: ParentNode): HTMLElement {
  const found = all(role, within).find((element) => nameOf(element) === name);
  if (!found) throw new Error(`No ${role} "${name}" among: ${names(role, within).join(" | ") || "none"}`);
  return found;
}

/** Presses an element by the keyboard: it has the focus first, as Tab gives it, then Enter clicks it. */
export const press = (element: HTMLElement) =>
  act(async () => {
    element.focus();
    element.click();
  });

/** Presses the button that name names, and lets what it opens open. */
export async function pressButton(name: string, within?: ParentNode) {
  await press(get("button", name, within));
  await settle();
}

/** Writes value in a field, as typing it does. */
export const type = (field: HTMLElement, value: string) =>
  act(async () => {
    const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    // React reads a field by its own setter, which a plain assignment goes through and hides
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });

/** A key, on what has the focus. */
export const key = (name: string, init: KeyboardEventInit = {}) =>
  act(async () => {
    const event = new KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...init });
    (document.activeElement ?? document.body).dispatchEvent(event);
  });

/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */

// How an element looks, for the tests of what is shown, when, and over what: what the app's own style sheet, as Tailwind
// makes it, gives the element by its classes, on a window so wide, with the pointer where the test says. jsdom has no
// layout and reads none of Tailwind's nested rules; of the rules for one class the last that holds counts, and of an
// element's classes the one the sheet has last, as in a browser. The browser's own judgement is the stories' (e2e).

import styles from "@/styles/globals.css?inline";

type Rule = { selector: string; when: string[]; property: string; value: string };

/** The sheet's rules by the class each is for, in its order. */
function rulesOf(sheet: string) {
  const byClass = new Map<string, Rule[]>();
  const around: { selector: string; when: string[] }[] = [{ selector: "", when: [] }];
  const plain = sheet.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, text, mark] of plain.matchAll(/((?:"[^"]*"|\\[\s\S]|[^{};"\\])*)([{};])/g)) {
    const { selector, when } = around.at(-1)!;
    const inner = text!.trim();
    if (mark === "{") {
      if (inner.startsWith("@media")) around.push({ selector, when: [...when, inner.slice(6).trim()] });
      else if (inner.startsWith("@"))
        around.push({ selector, when: inner.startsWith("@layer") ? when : [...when, inner] });
      else around.push({ selector: selector ? inner.replaceAll("&", selector) : inner, when });
      continue;
    }
    const [, property, value] = /^([\w-]+)\s*:\s*([\s\S]+)$/.exec(inner) ?? [];
    const own = /^\.((?:\\[\s\S]|[\w-])+)/.exec(selector)?.[1];
    if (property && own) {
      const name = own.replace(/\\([\s\S])/g, "$1");
      byClass.set(name, [...(byClass.get(name) ?? []), { selector, when, property, value: value! }]);
    }
    if (mark === "}") around.pop();
  }
  return byClass;
}

const sheet = rulesOf(styles);
const order = new Map([...sheet.keys()].map((name, at) => [name, at]));

/** What is around the page as it is looked at: the window's width, and what the pointer is over, if there is one. */
export type Seen = { width?: number; over?: Element; pointer?: boolean };

function holds(condition: string, { width = 1280, pointer = true }: Seen): boolean {
  if (/^\(hover:\s*hover\)$/.test(condition)) return pointer;
  if (/^\(hover:\s*none\)$/.test(condition)) return !pointer;
  const [, than, rem] = /^\(width (>=|<) ([\d.]+)rem\)$/.exec(condition) ?? [];
  if (!than) throw new Error(`fake-look.ts cannot tell whether "${condition}" holds`);
  return than === "<" ? width < Number(rem) * 16 : width >= Number(rem) * 16;
}

/**
 * What its classes give the element of the property, or its own style, which comes before them; undefined when neither
 * gives it any. Fails on a rule for it whose condition it cannot tell.
 */
export function look(element: Element, property: string, seen: Seen = {}): string | undefined {
  const own = (element as HTMLElement).style.getPropertyValue(property);
  if (own) return own;
  const under: Element[] = [];
  for (let each = seen.over ?? null; each; each = each.parentElement) under.push(each);
  for (const each of under) each.setAttribute("data-under-pointer", "");
  try {
    return [...element.classList]
      .toSorted((a, b) => (order.get(a) ?? -1) - (order.get(b) ?? -1))
      .flatMap((name) => sheet.get(name) ?? [])
      .findLast(
        (rule) =>
          rule.property === property &&
          element.matches(rule.selector.replace(/(?<!\\):hover/g, "[data-under-pointer]")) &&
          rule.when.every((condition) => holds(condition, seen))
      )?.value;
  } finally {
    for (const each of under) each.removeAttribute("data-under-pointer");
  }
}

/** Whether the element is there to be seen: neither it nor what holds it is taken away or transparent. */
export function isSeen(element: Element, seen?: Seen): boolean {
  for (let each: Element | null = element; each; each = each.parentElement) {
    if (
      each.hasAttribute("hidden") ||
      look(each, "display", seen) === "none" ||
      look(each, "visibility", seen) === "hidden"
    )
      return false;
    if (["0", "0%"].includes(look(each, "opacity", seen) ?? "")) return false;
  }
  return true;
}

/** Whether the pointer presses it, not what is under it: as it, or the nearest around it that says so, has it. */
export function takesPointer(element: Element, seen?: Seen): boolean {
  let at: Element | null = element;
  while (at && look(at, "pointer-events", seen) === undefined) at = at.parentElement;
  return !at || look(at, "pointer-events", seen) !== "none";
}

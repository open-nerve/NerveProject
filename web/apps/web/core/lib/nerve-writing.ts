/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { isEqual, sortBy } from "lodash-es";

const ADDRESSES = new Set(["href", "src"]);

/** An address as a browser writes it, which escapes it as nerve does. */
const addressOf = (value: string) =>
  URL.canParse(value, "https://local.invalid") ? new URL(value, "https://local.invalid").href : value;

/** What an element says by its attributes, each in one way of writing it: not by a style of nothing, nor by its classes. */
function attributesOf(element: Element): [string, string][] {
  const attributes = [...element.attributes].map(({ name, value }): [string, string] => {
    if (name === "style" && element instanceof HTMLElement) return [name, element.style.cssText];
    return [name, ADDRESSES.has(name) ? addressOf(value) : value];
  });
  return sortBy(
    attributes.filter(([name, value]) => name !== "class" && (name !== "style" || value !== "")),
    ([name]) => name
  );
}

type Written = string | [tag: string, attributes: [string, string][], content: Written[]];

/** What is in element, in one way of writing it: without the places to break a word that nerve puts in for a browser. */
const contentOf = (element: Element): Written[] =>
  [...element.childNodes].map((node) =>
    node instanceof Element ? [node.localName, attributesOf(node), contentOf(node)] : (node.textContent ?? "")
  );

function readText(html: string): Written[] {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  for (const place of body.querySelectorAll("wbr")) place.remove();
  body.normalize();
  return contentOf(body);
}

/**
 * Whether stored is the text sent as nerve writes it, which is seldom to the letter: it writes anew what it stores of the
 * markup. All that the text says is the same, though: its words, their format, its links, its pictures. Asked where a
 * change brought no answer: whether nerve has made it.
 */
export const isWrittenAs = (sent: unknown, stored: unknown): boolean =>
  sent === stored ||
  (typeof sent === "string" && typeof stored === "string" && isEqual(readText(sent), readText(stored)));

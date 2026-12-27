/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";

// The app imports these sheets for all of its pages, whose own elements they must leave alone: what a page writes of
// plain HTML, lists in lists among it, is taken by no rule of theirs.

const PAGE = `
  <h1>a</h1><h2>b</h2><h3>c</h3><p>d <a href="/">e</a> <code>f</code> <strong>g</strong> <img alt=""></p><p>h</p>
  <ul><li><ul><li></li></ul><ol><li></li></ol></li></ul>
  <ol><li><ul><li></li></ul><ol><li></li></ol></li></ol>
  <blockquote><p>i</p></blockquote><pre><code>j</code></pre><hr>
  <table><tbody><tr><th>k</th><td><p>l</p></td></tr></tbody></table>
  <form><label><input type="checkbox" checked></label><div tabindex="0"><span></span></div><button>m</button></form>`;

/** The selectors of the rules, those in a query too. What stands in a rule takes only what that rule does. */
const selectorsOf = (rules: Iterable<CSSRule>): string[] =>
  [...rules].flatMap((rule) =>
    rule instanceof CSSStyleRule ? [rule.selectorText] : rule instanceof CSSMediaRule ? selectorsOf(rule.cssRules) : []
  );

afterEach(() => {
  document.head.replaceChildren();
  document.body.replaceChildren();
});

it.each(["drag-drop", "editor", "github-dark", "table", "variables"])(
  "%s.css has no rule for a page's own elements",
  (sheet) => {
    const style = document.head.appendChild(document.createElement("style"));
    style.textContent = readFileSync(`src/styles/${sheet}.css`, "utf8");
    document.body.innerHTML = PAGE;
    const selectors = selectorsOf(style.sheet!.cssRules);
    expect(selectors.length).toBeGreaterThan(0);
    expect(selectors.filter((selector) => document.body.querySelector(selector))).toEqual([]);
  }
);

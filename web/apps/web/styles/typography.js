/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import typography from "@tailwindcss/typography";

/** What a text is made of, by its tags. What else the editor draws has margins of its own. */
const BLOCKS = "p, h1, h2, h3, h4, h5, h6, ul, ol, blockquote, pre, hr, table, img";

/** "h2 + *" as "h2 + p, h2 + h1, …"; another selector as it is. */
const named = (selector) =>
  selector.endsWith(" + *") ? BLOCKS.replace(/\w+/g, (tag) => selector.replace("*", tag)) : selector;

const { handler, config } = typography();
const sizes = Object.entries(config.theme.typography).map(([size, { css }]) => [
  size,
  {
    css: [css]
      .flat()
      .map((rules) => Object.fromEntries(Object.entries(rules).map(([at, style]) => [named(at), style]))),
  },
]);

/**
 * @tailwindcss/typography, but that its rules for whatever follows a heading or a line, which take its margin off, name
 * the blocks they are for (globals.test.ts says why).
 */
export default { handler, config: { theme: { typography: Object.fromEntries(sizes) } } };

// The third-party notices' names and license expressions (M8 P7a spec §2.6; split out of tools/notices-read.mjs,
// M8 P7c spec §2.3): which file names are license files, a module path as the module cache spells it, whether an
// SPDX expression is allowed by the table and the ids it holds, and the fallback a package takes its copyright line
// from. Pure functions: tools/notices-read.mjs reads with them, tools/notices-judge.mjs judges with them.

// spec §2.6 item 1 as the controller narrowed it after T2 (ruling ③): LICENSE, LICENCE, COPYING, NOTICE or UNLICENSE,
// bare or with an SPDX-like suffix that names a license family (-MIT, .APACHE2, -BSD-3-Clause, -APACHE-2.0), then bare
// or .txt or .md (LICENSE-MIT.txt); any other extension is a page about a license, not its text (website/docs/
// license.mdx, LICENSE.html). Case-insensitive.
const LICENSE_NAME =
  /^(?:LICEN[CS]E|COPYING|NOTICE|UNLICENSE)(?:[-.](?:0BSD|AGPL|APACHE|BSD|CC0|GPL|ISC|LGPL|MIT|MPL|OFL|PYTHON|UNLICENSE|ZLIB)\d*(?:-[0-9A-Z]+|\.\d+)*)?(?:\.(?:md|txt))?$/i;
export const isLicenseName = (name) => LICENSE_NAME.test(name);

// A module path or version as the module cache spells it (golang.org/x/mod/module's EscapePath): each upper-case
// letter becomes "!" and its lower case; a text that already holds "!" has no spelling (null).
export function escapeModulePath(text) {
  return text.includes("!") ? null : text.replace(/[A-Z]/g, (letter) => `!${letter.toLowerCase()}`);
}

const OPERATORS = new Set(["AND", "OR", "WITH", "(", ")"]);
const tokensOf = (expression) => (typeof expression === "string" ? expression.match(/[()]|[^\s()]+/g) : null) ?? [];
export const licenseIds = (expression) => tokensOf(expression).filter((token) => !OPERATORS.has(token));

// Why an SPDX expression is not allowed by the table, or null when it is (spec §2.6 item 5): OR needs one allowed
// branch and AND every branch, AND binds before OR, parentheses as written; an exception (WITH) is never allowed, nor
// anything that is no expression.
export function disallowed(expression, allowed) {
  const tokens = tokensOf(expression);
  if (tokens.length === 0) return "no license";
  if (tokens.includes("WITH")) return "an exception (WITH), which the table never takes";
  const outside = [];
  let at = 0;
  function atom() {
    const token = tokens[at++];
    if (token === "(") {
      const value = either();
      if (tokens[at++] !== ")") throw new Error("a parenthesis left open");
      return value;
    }
    if (token === undefined || OPERATORS.has(token)) throw new Error(`${token ?? "the end"} where a license should be`);
    if (Object.hasOwn(allowed, token)) return true;
    outside.push(token);
    return false;
  }
  function both() {
    let value = atom();
    while (tokens[at] === "AND") {
      at++;
      value = atom() && value;
    }
    return value;
  }
  function either() {
    let value = both();
    while (tokens[at] === "OR") {
      at++;
      value = both() || value;
    }
    return value;
  }
  try {
    const value = either();
    if (at < tokens.length) return `${tokens[at]} where the expression should end`;
    return value ? null : `${outside.join(", ")} not in the table`;
  } catch (error) {
    return error.message;
  }
}

// The fallback entry a package takes its copyright line from: its name's, else its scope's ("@tiptap/*").
export function fallbackKey(name, fallback) {
  const keys = name.startsWith("@") ? [name, `${name.split("/")[0]}/*`] : [name];
  return keys.find((key) => Object.hasOwn(fallback, key));
}

// A package's registered "covers" (TN.web.covers), if any, and the license ids it takes from its fallback: those its
// "covers" gives to "fallback"; without "covers", its whole license when it holds no license file (one id, judge checks).
export const coversOf = (name, covers) => (Object.hasOwn(covers, name) ? covers[name] : undefined);
export function fallbackIds(p, allCovers) {
  const covers = coversOf(p.name, allCovers);
  if (covers !== undefined) return Object.keys(covers).filter((id) => covers[id].includes("fallback"));
  return p.files.length === 0 ? [p.license] : [];
}

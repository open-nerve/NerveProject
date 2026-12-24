/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, it } from "vitest";
import { isStorableHref, toLinkUrl } from "./link-url";

describe("toLinkUrl", () => {
  it.each([
    ["https://example.com/a?b=c#d", "https://example.com/a?b=c#d"],
    ["http://localhost:3000", "http://localhost:3000"],
    ["mailto:ada@example.com", "mailto:ada@example.com"],
    ["tel:+15550100", "tel:+15550100"],
    ["  https://example.com ", "https://example.com"],
    ["example.com", "https://example.com"],
    ["localhost:3000", "https://localhost:3000"],
    ["example.com:8080/x", "https://example.com:8080/x"],
    ["192.168.1.10:9000?q=1", "https://192.168.1.10:9000?q=1"],
  ])("takes %j as %j", (typed, url) => {
    expect(toLinkUrl(typed)).toBe(url);
  });

  it.each([
    "ftp://files.example.com/x",
    "vscode://file/x",
    "ssh://git@example.com/x",
    "file:///etc/hosts",
    "javascript:alert(1)",
    "\tjava\nscript:alert(1)",
    "data:text/html,x",
    "localhost:99999",
    "two words",
    "",
  ])("refuses %j", (typed) => {
    expect(toLinkUrl(typed)).toBeNull();
  });
});

it.each([
  ["https://example.com", true],
  ["/issues/1", true],
  ["#anchor", true],
  ["ftp://example.com", false],
  ["localhost:3000", false],
  ["\u0001 java\tscript:alert(1)", false],
])("says whether the server keeps a link to %j: %s", (href, kept) => {
  expect(isStorableHref(href)).toBe(kept);
});

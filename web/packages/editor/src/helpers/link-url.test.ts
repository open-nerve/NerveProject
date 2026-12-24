/** Copyright (c) 2026-present OpenNerve. SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, it } from "vitest";
import { isStorableHref, toLinkUrl } from "./link-url";

describe("toLinkUrl", () => {
  it.each([
    ["https://example.com/a?b=c#d", "https://example.com/a?b=c#d"],
    ["http://localhost:3000", "http://localhost:3000/"],
    ["HTTPS://Example.com", "https://example.com/"],
    ["  https://example.com/a ", "https://example.com/a"],
    ["https://example.com/a b?c d#e f", "https://example.com/a%20b?c%20d#e%20f"],
    ["https://example.com?discount=5%", "https://example.com/?discount=5%"],
    ["https://例え.jp/路径", "https://xn--r8jz45g.jp/%E8%B7%AF%E5%BE%84"],
    ["example.com", "https://example.com/"],
    ["localhost:3000", "https://localhost:3000/"],
    ["example.com:8080/x", "https://example.com:8080/x"],
    ["192.168.1.10:9000?q=1", "https://192.168.1.10:9000/?q=1"],
    ["mailto:ada@example.com", "mailto:ada@example.com"],
    ["tel:+15550100", "tel:+15550100"],
    ["/issues/1", "/issues/1"],
    ["#anchor", "#anchor"],
    ["?q=1", "?q=1"],
  ])("takes %j as %j", (typed, url) => {
    expect(toLinkUrl(typed)).toBe(url);
    expect(isStorableHref(url)).toBe(true);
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
    "https://exa mple.com/",
    "https://example.com:port/",
    "http://[::1",
    "https://",
    "https://example.com/%zz",
    "https://exa{mple.com",
    "example.com/100%",
    "mailto:ada@example.com?subject=a b",
    "tel:555 0100",
    "/a b",
    "/%zz",
    "two words",
    "#",
    "",
    " ",
  ])("refuses %j", (typed) => {
    expect(toLinkUrl(typed)).toBeNull();
  });
});

// Each answer is the server's own: whether its content policy keeps the link.
it.each([
  ["https://example.com", true],
  ["HTTPS://EXAMPLE.COM/Path", true],
  [" https://example.com ", true],
  ["https://example.com/a?b=%zz", true],
  ["https://example.com:99999/", true],
  ["mailto:50%@example.com", true],
  ["/issues/1", true],
  ["issues/1:2", true],
  ["//example.com/x", true],
  ["#anchor", true],
  ["https://%E4%BE%8B%E3%81%88.jp/", true],
  ["https://ada:p@ss@example.com:8080/", true],
  ["https://[::1]:8080/x", true],
  ["", false],
  ["#", false],
  ["https://exa{mple.com/", false],
  ["https://example.com/a b", false],
  ["https://example.com/%zz", false],
  ["https://example.com/#%zz", false],
  ["https://example.com:port/", false],
  ["http://[::1", false],
  ["/%zz", false],
  ["tel:555 0100", false],
  ["192.168.1.10:9000", false],
  ["ftp://example.com", false],
  ["localhost:3000", false],
  ["\u0001 java\tscript:alert(1)", false],
  ["JavaScript:alert(1)", false],
])("says whether the server keeps a link to %j: %s", (href, kept) => {
  expect(isStorableHref(href)).toBe(kept);
});

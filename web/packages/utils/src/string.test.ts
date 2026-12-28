// @vitest-environment jsdom
/**
 * Copyright (c) 2026-present OpenNerve
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  checkEmailValidity,
  copyTextToClipboard,
  isCommentEmpty,
  isEmptyHtmlString,
  joinUrlPath,
  trimEmail,
} from "./string";

// What the editor writes for a description that holds only an image, or only a mention. The draft modal asks
// isEmptyHtmlString whether a new work item's description is empty (an empty one closes without asking), and
// isCommentEmpty asks it for a comment: both count the same tags as content.
const IMAGE_ONLY =
  '<image-component src="asset-1" width="35%" alignment="center" status="uploaded"></image-component><p></p>';
const MENTION_ONLY =
  '<p><mention-component id="mention-1" entity_identifier="user-1" entity_name="user_mention"></mention-component></p>';

describe("isEmptyHtmlString", () => {
  it("is empty when there is no text", () => {
    expect(isEmptyHtmlString("<p></p>")).toBe(true);
    expect(isEmptyHtmlString("<p>&nbsp;</p><p><br></p>")).toBe(true);
    expect(isEmptyHtmlString("<p>x</p>")).toBe(false);
  });

  it("does not call an image-only or mention-only description empty", () => {
    expect(isEmptyHtmlString(IMAGE_ONLY)).toBe(false);
    expect(isEmptyHtmlString(MENTION_ONLY)).toBe(false);
    expect(isEmptyHtmlString('<p></p><img src="x">')).toBe(false);
  });
});

describe("isCommentEmpty", () => {
  it("counts an image or a mention as content", () => {
    expect(isCommentEmpty(undefined)).toBe(true);
    expect(isCommentEmpty("<p></p>")).toBe(true);
    expect(isCommentEmpty("  ")).toBe(true);
    expect(isCommentEmpty(IMAGE_ONLY)).toBe(false);
    expect(isCommentEmpty(MENTION_ONLY)).toBe(false);
  });
});

// The sign-in and sign-up forms flag an address this check refuses: rule P (M8 P5 spec §2.6), nerve's. A local part
// is a run of dot-separated words of letters, digits and !#$%&'*+/=?^_`{|}~-, or printable ASCII between two quotes
// (a quote or a backslash escaped by a backslash); a space never.
describe("checkEmailValidity", () => {
  it("takes a plain, a dotted or a quoted local part, and a name or an IP address for the domain", () => {
    for (const email of ["user@example.com", "first.last@mail.example.org", '"a@b"@example.com', "user@[192.168.0.1]"])
      expect(checkEmailValidity(email), email).toBe(true);
  });

  it("refuses a quote or a backslash outside quotes, a space anywhere, an unclosed quote, and no domain", () => {
    for (const email of [
      '"john doe"@example.com',
      'jo"hn@example.com',
      'john.do"e@example.com',
      '"john@example.com',
      "jo\\hn@example.com",
      "john doe@example.com",
      "user@",
      "hello world",
      "",
    ])
      expect(checkEmailValidity(email), email).toBe(false);
  });
});

// Rule P (M8 P5 spec §2.6, R4): the addresses of api/testdata/email-address.json, each valid or not as the file says,
// which nerve answers by ValidEmail(NormalizeEmail(raw)) (server/internal/shared/email_test.go reads the same file).
// Each pair is a raw input and what nerve's NormalizeEmail makes of it: the page answers the two alike, and its trim,
// which the invitation form sends with, is nerve's.
type EmailRow = { name: string; raw: string };
// read from the package's directory, where vitest runs (jsdom's URL is no file URL: the editor package's precedent)
const vectors: { valid: EmailRow[]; invalid: EmailRow[]; normalized: { raw: string; normalized: string }[] } =
  JSON.parse(readFileSync("../../../api/testdata/email-address.json", "utf8"));
/** A-Z to a-z and nothing else, as NormalizeEmail folds. */
const foldAZ = (s: string) => s.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));

describe("rule P on api/testdata/email-address.json", () => {
  it("answers every address as nerve does", () => {
    for (const { name, raw } of vectors.valid) expect.soft(checkEmailValidity(raw), name).toBe(true);
    for (const { name, raw } of vectors.invalid) expect.soft(checkEmailValidity(raw), name).toBe(false);
    for (const { raw, normalized } of vectors.normalized)
      expect.soft(checkEmailValidity(raw), JSON.stringify(raw)).toBe(checkEmailValidity(normalized));
  });

  it("trims only ASCII white space, as nerve does", () => {
    for (const { raw, normalized } of vectors.normalized)
      expect.soft(foldAZ(trimEmail(raw)), JSON.stringify(raw)).toBe(normalized);
  });
});

// On an origin that is not secure (a server on plain http), navigator.clipboard is undefined and the copy is
// document.execCommand("copy") on a selected textarea. Its failure reaches the caller, as a rejected
// navigator.clipboard.writeText does, so that the page does not report a copy that did not happen.
describe("copyTextToClipboard without navigator.clipboard", () => {
  /** What the stand-in for execCommand("copy") does: returns true or false, or throws. */
  let outcome: "copies" | "fails" | "throws";
  /** The text selected when the command ran, for each run. */
  let selected: string[];

  beforeEach(() => {
    selected = [];
    // jsdom has neither; each is defined on the instance, and deleted after the test
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    Object.defineProperty(document, "execCommand", {
      configurable: true,
      value: (command: string) => {
        const area = document.activeElement as HTMLTextAreaElement;
        selected.push(`${command}:${area.value.slice(area.selectionStart, area.selectionEnd)}`);
        if (outcome === "throws") throw new DOMException("The command is not supported.", "NotSupportedError");
        return outcome === "copies";
      },
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(navigator, "clipboard");
    Reflect.deleteProperty(document, "execCommand");
  });

  it("rejects when the command reports that it did not copy, and leaves no textarea", async () => {
    outcome = "fails";
    await expect(copyTextToClipboard("nrv_pat_secret")).rejects.toThrow();
    expect(selected).toEqual(["copy:nrv_pat_secret"]);
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("rejects when the command throws, and leaves no textarea", async () => {
    outcome = "throws";
    await expect(copyTextToClipboard("nrv_pat_secret")).rejects.toThrow("The command is not supported.");
    expect(selected).toEqual(["copy:nrv_pat_secret"]);
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("resolves when the command copies the text, which it selected, and leaves no textarea", async () => {
    outcome = "copies";
    await expect(copyTextToClipboard("nrv_pat_secret")).resolves.toBeUndefined();
    expect(selected).toEqual(["copy:nrv_pat_secret"]);
    expect(document.querySelector("textarea")).toBeNull();
  });
});

it.each([
  { segments: ["/acme", "/projects/"], path: "/acme/projects/" },
  { segments: ["acme/", "projects"], path: "/acme/projects" },
  { segments: ["/acme//", "", "//projects", "p-1"], path: "/acme/projects/p-1" },
  { segments: ["/"], path: "/" },
  { segments: ["", ""], path: "" },
  { segments: [], path: "" },
])("joins $segments into $path, one slash between two", ({ segments, path }) => {
  expect(joinUrlPath(...segments)).toBe(path);
});
